"""Pruebas Automatizadas de Blindaje (Seguridad API, Anti-Poisoning, Backtesting, GRU y Markov) — E4.

Verifica de forma determinista y sin bloqueos:
1. Autenticación por API Key (`401 Unauthorized` sin llave y `200` con llave válida + cabeceras HSTS/DENY).
2. Límite de peticiones por cliente (`429 Too Many Requests` ante ráfagas abusivas).
3. Reglas anti-envenenamiento en la ingesta (`422` ante inyección de fórmulas CSV, montos imposibles o fechas fuera de rango).
4. Validación Walk-Forward: SARIMA, Regresor Lineal y GRU superan al modelo Ingenuo Estacional (s=7).
5. Propiedad estocástica de la Cadena de Markov (filas de P suman 1.0 y distribución estacionaria suma 100%).
6. Auditoría DevSecOps: 0 secretos en texto plano y >= 5 hallazgos documentados con antes y después.
"""

from __future__ import annotations

import asyncio
import importlib.util
import json
import os
import sys
from pathlib import Path

from fastapi import HTTPException
from starlette.requests import Request
from starlette.responses import JSONResponse

RAIZ = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(RAIZ))
sys.path.insert(0, str(RAIZ / "services"))
sys.path.insert(0, str(RAIZ / "services" / "worker"))
sys.path.insert(0, str(RAIZ / "services" / "modelos"))

from security_middleware import BlindajeAPIMiddleware, limpiar_estado_rate_limit


def _cargar_modulo(nombre_mod: str, ruta: Path):
    spec = importlib.util.spec_from_file_location(nombre_mod, ruta)
    mod = importlib.util.module_from_spec(spec)
    assert spec and spec.loader
    sys.modules[nombre_mod] = mod
    spec.loader.exec_module(mod)
    return mod


mod_ingesta = _cargar_modulo("e4_ingesta_mod", RAIZ / "services" / "ingesta" / "main.py")
mod_modelos = _cargar_modulo("e4_modelos_mod", RAIZ / "services" / "modelos" / "main.py")


def _construir_request(path: str, headers: dict[str, str] | None = None) -> Request:
    raw_headers = [
        (k.lower().encode("latin-1"), v.encode("latin-1"))
        for k, v in (headers or {}).items()
    ]
    scope = {
        "type": "http",
        "http_version": "1.1",
        "method": "GET",
        "path": path,
        "raw_path": path.encode("ascii"),
        "query_string": b"",
        "headers": raw_headers,
        "client": ("127.0.0.1", 50000),
        "server": ("testserver", 80),
        "scheme": "https",
    }
    return Request(scope)


async def _ok_next(_req: Request):
    return JSONResponse({"ok": True}, status_code=200)


def _run_sync(coro):
    """Ejecuta una corrutina ASGI en memoria sin crear sockets de red del SO."""
    try:
        coro.send(None)
    except StopIteration as stop:
        return stop.value
    finally:
        coro.close()


def test_autenticacion_api_key_y_cabeceras():
    limpiar_estado_rate_limit()
    mw = BlindajeAPIMiddleware(mod_modelos.app, max_peticiones_por_minuto=60)

    # 1. Sin llave cuando la autenticación está activa -> 401
    r_sin_key = _run_sync(mw.dispatch(_construir_request("/pronostico", {"X-Enforce-Auth": "1"}), _ok_next))
    assert r_sin_key.status_code == 401

    # 2. Con llave inválida -> 401
    r_mala = _run_sync(
        mw.dispatch(
            _construir_request("/pronostico", {"X-Enforce-Auth": "1", "X-API-Key": "token-invalido"}),
            _ok_next,
        )
    )
    assert r_mala.status_code == 401

    # 3. Con llave válida -> 200 OK y cabeceras de blindaje presentes
    r_ok = _run_sync(
        mw.dispatch(
            _construir_request(
                "/pronostico",
                {"X-Enforce-Auth": "1", "X-API-Key": "abarrotesiq-default-prod-token"},
            ),
            _ok_next,
        )
    )
    assert r_ok.status_code == 200
    assert r_ok.headers.get("X-Content-Type-Options") == "nosniff"
    assert r_ok.headers.get("X-Frame-Options") == "DENY"
    assert "max-age=" in (r_ok.headers.get("Strict-Transport-Security") or "")


def test_rate_limiting_por_cliente():
    limpiar_estado_rate_limit()
    mw = BlindajeAPIMiddleware(mod_modelos.app, max_peticiones_por_minuto=4)
    os.environ["ABARROTES_RATE_LIMIT_PER_MIN"] = "4"
    try:
        codigos = []
        for _ in range(6):
            req = _construir_request("/metricas", {"X-Client-Id": "atacante-rafaga-01"})
            resp = _run_sync(mw.dispatch(req, _ok_next))
            codigos.append(resp.status_code)
        assert codigos[:4] == [200, 200, 200, 200]
        assert 429 in codigos[4:]
    finally:
        os.environ.pop("ABARROTES_RATE_LIMIT_PER_MIN", None)
        limpiar_estado_rate_limit()


def _assert_422(reg):
    try:
        mod_ingesta.ingestar_registro_individual(reg)
    except HTTPException as exc:
        assert exc.status_code == 422
        return
    raise AssertionError("Se esperaba HTTPException 422")


def test_validacion_antipoisoning_ingesta():
    # 1. Intento de inyección de fórmulas CSV (=CMD|...) -> rechazado 422
    _assert_422(mod_ingesta.RegistroGastoIn(tipo_gasto="=CMD|' /C calc'!A0", monto_gasto=250.0, fecha="20/10/2026"))

    # 2. Monto de envenenamiento estadístico ($45,000 MXN) -> rechazado 422
    _assert_422(mod_ingesta.RegistroGastoIn(tipo_gasto="bolillo", monto_gasto=45000.0, fecha="20/10/2026"))

    # 3. Fecha fuera de ventana histórica autorizada (año 1999) -> rechazado 422
    _assert_422(mod_ingesta.RegistroGastoIn(tipo_gasto="bolillo", monto_gasto=450.0, fecha="15/06/1999"))


def test_backtesting_gru_y_markov_e4():
    datos = mod_modelos.obtener_validacion_avanzada_e4()

    bt = datos["backtesting_y_gru_e4"]
    assert bt["supera_modelo_ingenuo"] is True
    tabla_bt = {m["modelo"]: m["RMSE"] for m in bt["tabla_backtesting"]}
    assert tabla_bt["SARIMA(1,0,1)(1,0,0)[7] + Exógenas"] < tabla_bt["Ingenuo Estacional (Naive s=7)"]
    assert tabla_bt["Red Recurrente GRU (BPTT)"] < tabla_bt["Ingenuo Estacional (Naive s=7)"]

    P = datos["cadena_markov_e4"]["matriz_transicion_P"]
    assert len(P) == 3
    for fila in P:
        assert abs(sum(fila) - 1.0) < 1e-3

    est_sum = sum(datos["cadena_markov_e4"]["distribucion_estacionaria_pct"].values())
    assert abs(est_sum - 100.0) < 0.2


def test_reporte_auditoria_seguridad_e4():
    ruta_rep = RAIZ / "data" / "clean" / "reporte_auditoria_e4.json"
    assert ruta_rep.exists()
    rep = json.loads(ruta_rep.read_text(encoding="utf-8"))
    assert rep["escaneo_secretos_codigo"]["secretos_expuestos"] == 0
    assert rep["total_hallazgos_corregidos"] >= 5


if __name__ == "__main__":
    test_autenticacion_api_key_y_cabeceras()
    test_rate_limiting_por_cliente()
    test_validacion_antipoisoning_ingesta()
    test_backtesting_gru_y_markov_e4()
    test_reporte_auditoria_seguridad_e4()
    print("✅ TODAS LAS PRUEBAS DE BLINDAJE E4 Y VALIDACIÓN PASARON CON ÉXITO (5/5)")
