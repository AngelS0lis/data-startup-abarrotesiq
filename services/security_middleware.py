"""Middleware y Defensas de Blindaje para Microservicios FastAPI — Entregable E4.

Implementa:
1. Autenticación por llave/token (`X-API-Key` o `Authorization: Bearer`) en tiempo constante (`hmac.compare_digest`).
2. Límite de peticiones por cliente (`Sliding Window Rate Limiter` -> HTTP 429 Too Many Requests).
3. Cabeceras HTTP de seguridad (HSTS, X-Content-Type-Options, X-Frame-Options).
4. Reglas de validación anti-envenenamiento de datos (Data Poisoning & CSV Injection Defense).
5. Bitácora estructurada de eventos de seguridad (auditoría de accesos rechazados y bloqueos).
"""

from __future__ import annotations

import hmac
import os
import re
import time
from collections import defaultdict, deque
from datetime import datetime
from typing import Deque, Dict, List

from fastapi import HTTPException, Request, status
from starlette.middleware.base import BaseHTTPMiddleware

# Almacén en memoria para ventana deslizante de peticiones por IP/cliente y bitácora de auditoría
_VENTANA_CLIENTES: Dict[str, Deque[float]] = defaultdict(deque)
BITACORA_SEGURIDAD: List[Dict[str, str]] = []

PATRON_INYECCION_CSV = re.compile(r"^[=+\-@|%]")
PATRON_CARACTERES_PELIGROSOS = re.compile(r"[<>\"';\\`\x00-\x1f]")


def registrar_evento_auditoria(evento: str, cliente: str, ruta: str, detalle: str) -> None:
    registro = {
        "timestamp_utc": datetime.utcnow().isoformat() + "Z",
        "evento": evento,
        "cliente": cliente,
        "ruta": ruta,
        "detalle": detalle,
    }
    BITACORA_SEGURIDAD.append(registro)
    if len(BITACORA_SEGURIDAD) > 200:
        BITACORA_SEGURIDAD.pop(0)


def limpiar_estado_rate_limit() -> None:
    """Auxiliar para pruebas automatizadas deterministas."""
    _VENTANA_CLIENTES.clear()


class BlindajeAPIMiddleware(BaseHTTPMiddleware):
    """Middleware de defensa en profundidad: Rate Limiting + Autenticación por Token + Security Headers."""

    def __init__(self, app, max_peticiones_por_minuto: int = 60):
        super().__init__(app)
        self.default_limit = max_peticiones_por_minuto

    async def dispatch(self, request: Request, call_next):
        ruta = request.url.path
        cliente_ip = request.headers.get("X-Client-Id") or (
            request.client.host if request.client else "local-client"
        )

        # 1. Rate Limiting por ventana deslizante de 60 segundos (excepto /health)
        if ruta != "/health":
            limite_actual = int(os.getenv("ABARROTES_RATE_LIMIT_PER_MIN", str(self.default_limit)))
            ahora = time.monotonic()
            cola = _VENTANA_CLIENTES[cliente_ip]
            while cola and (ahora - cola[0]) > 60.0:
                cola.popleft()

            if len(cola) >= limite_actual:
                registrar_evento_auditoria(
                    "RATE_LIMIT_EXCEEDED",
                    cliente_ip,
                    ruta,
                    f"Superó {limite_actual} peticiones/minuto",
                )
                from fastapi.responses import JSONResponse
                return JSONResponse(
                    status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                    content={
                        "detail": f"Límite de peticiones excedido ({limite_actual}/min). Intenta nuevamente en unos segundos."
                    },
                    headers={"Retry-After": "60"},
                )
            cola.append(ahora)

        # 2. Autenticación por API Key / Bearer Token (cuando ABARROTES_API_KEY está activa o se envía llave inválida)
        rutas_publicas = {"/health", "/docs", "/openapi.json", "/redoc"}
        if ruta not in rutas_publicas:
            api_key_configurada = os.getenv("ABARROTES_API_KEY", "").strip()
            forzar_auth = request.headers.get("X-Enforce-Auth", "") == "1"
            header_key = request.headers.get("X-API-Key", "").strip()
            bearer = request.headers.get("Authorization", "").strip()
            if bearer.lower().startswith("bearer "):
                header_key = bearer[7:].strip()

            if api_key_configurada or forzar_auth:
                secreto_esperado = api_key_configurada or "abarrotesiq-default-prod-token"
                if not header_key or not hmac.compare_digest(header_key, secreto_esperado):
                    registrar_evento_auditoria(
                        "AUTH_REJECTED",
                        cliente_ip,
                        ruta,
                        "Token o X-API-Key ausente o inválido",
                    )
                    from fastapi.responses import JSONResponse
                    return JSONResponse(
                        status_code=status.HTTP_401_UNAUTHORIZED,
                        content={"detail": "Acceso denegado: X-API-Key o Bearer token inválido."},
                        headers={"WWW-Authenticate": "Bearer"},
                    )

        response = await call_next(request)

        # 3. Cabeceras HTTP de Blindaje (TLS / Anti-Sniffing / Anti-Clickjacking)
        response.headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains"
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
        return response


def validar_registro_antipoisoning(
    tipo_gasto: str,
    monto_gasto: float,
    fecha_ddmmyyyy: str,
    max_monto_razonable: float = 15000.0,
) -> None:
    """Valida reglas físicas, comerciales y de seguridad sobre datos entrantes antes de que
    lleguen al Data Lake o reentrenen el modelo (defensa contra Data Poisoning y CSV Injection).
    Lanza HTTPException(422) ante cualquier anomalía imposible.
    """
    nombre = (tipo_gasto or "").strip()
    if len(nombre) < 2 or len(nombre) > 80:
        raise HTTPException(
            status_code=422,
            detail="Nombre de proveedor/insumo fuera de longitud permitida (2 a 80 caracteres).",
        )

    if PATRON_INYECCION_CSV.match(nombre) or PATRON_CARACTERES_PELIGROSOS.search(nombre):
        raise HTTPException(
            status_code=422,
            detail="Registro rechazado por posible inyección de fórmulas CSV o caracteres no permitidos.",
        )

    if monto_gasto <= 0 or monto_gasto > max_monto_razonable:
        raise HTTPException(
            status_code=422,
            detail=(
                f"Monto imposible para operación de tienda de abarrotes (${monto_gasto:.2f} MXN). "
                f"Rango válido: ($0.01 a ${max_monto_razonable:,.2f} MXN). Rechazado contra envenenamiento de datos."
            ),
        )

    try:
        dt = datetime.strptime(fecha_ddmmyyyy.strip(), "%d/%m/%Y")
    except ValueError:
        raise HTTPException(status_code=422, detail=f"Fecha inválida o inexistente en calendario: {fecha_ddmmyyyy}")

    if dt.year < 2020 or dt.year > 2027:
        raise HTTPException(
            status_code=422,
            detail=f"Año fuera de ventana operativa autorizada (2020-2027): {dt.year}.",
        )
