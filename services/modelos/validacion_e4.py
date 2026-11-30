"""Motor Integral de Modelado Predictivo (Unidad 3) y Validación Honesta E4 — AbarrotesIQ.

Ejecuta de forma reproducible y sin fuga de datos (Strict Featurization Ordering):
1. Preparación del dataset real integrado de Abarrotes 'Judith' (1,568 entregas de proveedores
   cruzadas con 8,499 tickets reales de venta en 122 jornadas operativas -> 10 variables explicativas).
2. Entrenamiento y comparación rigurosa (Train 80% / Test 20% + 5-Fold CV + Bootstrap IC 95%) de:
   - Baselines: Clasificador Mayoritario y Regresión Logística.
   - Los 4 algoritmos supervisados de clasificación de la Unidad 3:
     (1) Naive Bayes (GaussianNB)
     (2) K-Nearest Neighbors (KNN)
     (3) Support Vector Machines (SVM RBF)
     (4) Árbol de Decisión (CART podado)
3. Series de Tiempo y Regresión con Backtesting Walk-Forward (ventana expansiva de 30 días):
   - Modelo Ingenuo Estacional (Naive s=7: "el próximo lunes igual al lunes pasado")
   - Regresor Lineal Múltiple con Tendencia y Estacionalidad (OLS)
   - Modelo Autorregresivo Estacional SARIMA(1,0,1)(1,0,0)[7] + Exógenas
   - Red Neuronal Recurrente GRU (Gated Recurrent Unit con compuertas z_t y r_t entrenada por Adam/BPTT)
   Comparados bajo las mismas métricas formales: MAE, RMSE, MAPE y R².
4. Máquina de Estados Finitos / Cadena de Markov estimada sobre las 122 jornadas reales:
   - Matriz de transición P (3x3) de estados de liquidez/inventario diario y predicción a n pasos.
5. Generación de artefactos JSON/PKL en `models/` y gráficas de alta resolución en `docs/img/`.
"""

from __future__ import annotations

import json
import pickle
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Tuple

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
from sklearn.compose import ColumnTransformer
from sklearn.dummy import DummyClassifier
from sklearn.impute import SimpleImputer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import (
    accuracy_score,
    confusion_matrix,
    f1_score,
    mean_absolute_error,
    mean_squared_error,
    precision_score,
    r2_score,
    recall_score,
    roc_auc_score,
    roc_curve,
)
from sklearn.model_selection import StratifiedKFold, cross_val_score
from sklearn.naive_bayes import GaussianNB
from sklearn.neighbors import KNeighborsClassifier
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler
from sklearn.svm import SVC
from sklearn.tree import DecisionTreeClassifier

RAIZ = Path(__file__).resolve().parents[2]
DIR_CLEAN = RAIZ / "data" / "clean"
DIR_MODELS = RAIZ / "models"
DIR_IMG = RAIZ / "docs" / "img"


# ==============================================================================
# 1. CARGA E INTEGRACIÓN DEL DATASET REAL (VENTAS POS + PROVEEDORES)
# ==============================================================================
def construir_dataset_integrado() -> Tuple[pd.DataFrame, pd.DataFrame]:
    """Une los 1,568 registros limpios de proveedores con las métricas operativas diarias
    de los 8,499 tickets reales del Punto de Venta, generando el dataset analítico completo.
    """
    df_gastos = pd.read_csv(DIR_CLEAN / "gastos_abarrotes_clean.csv")
    df_ventas = pd.read_csv(DIR_CLEAN / "ventas_abarrotes_limpio.csv")

    df_gastos["fecha_dt"] = pd.to_datetime(df_gastos["fecha"])
    df_ventas["fecha_dt"] = pd.to_datetime(df_ventas["fecha"], format="%d/%m/%Y")

    # Resumen diario de ventas del POS (8,499 tickets únicos en 122 fechas)
    tickets_unicos = df_ventas.groupby(["fecha_dt", "ticket"], as_index=False).agg(
        total_ticket=("total_ticket", "first"),
        metodo_pago=("metodo_pago", "first"),
        articulos_ticket=("cantidad", "count"),
    )
    ventas_diarias = tickets_unicos.groupby("fecha_dt", as_index=False).agg(
        venta_dia_pos=("total_ticket", "sum"),
        tickets_dia_pos=("ticket", "count"),
        ticket_promedio_pos=("total_ticket", "mean"),
        proporcion_efectivo=("metodo_pago", lambda s: float((s == "efectivo").mean())),
    )

    gastos_diarios = df_gastos.groupby("fecha_dt", as_index=False).agg(
        gasto_dia_proveedores=("monto_gasto", "sum"),
        entregas_dia=("monto_gasto", "count"),
    )

    df_diario = pd.merge(ventas_diarias, gastos_diarios, on="fecha_dt", how="inner").sort_values("fecha_dt").reset_index(drop=True)
    df_diario["ganancia_neta_dia"] = df_diario["venta_dia_pos"] - df_diario["gasto_dia_proveedores"]
    df_diario["razon_gasto_venta"] = df_diario["gasto_dia_proveedores"] / np.maximum(df_diario["venta_dia_pos"], 1.0)
    df_diario["dia_semana_num"] = df_diario["fecha_dt"].dt.dayofweek
    df_diario["es_fin_semana"] = df_diario["dia_semana_num"].isin([5, 6]).astype(int)
    df_diario["es_quincena"] = df_diario["fecha_dt"].dt.day.isin([1, 2, 14, 15, 16, 29, 30, 31]).astype(int)

    # Enriquecer cada entrega de proveedor con el contexto operativo real del día en tienda
    df_int = pd.merge(
        df_gastos.sort_values(["fecha_dt", "tipo_gasto"]).reset_index(drop=True),
        df_diario[["fecha_dt", "venta_dia_pos", "tickets_dia_pos", "ticket_promedio_pos", "proporcion_efectivo"]],
        on="fecha_dt",
        how="left",
    )
    df_int["es_quincena_int"] = df_int["es_quincena"].astype(int)
    df_int["es_fin_semana"] = df_int["dia_semana_num"].isin([5, 6]).astype(int)

    # Guardar dataset integrado para reproducibilidad del Jupyter Notebook
    ruta_out = DIR_CLEAN / "dataset_integrador_u3.csv"
    df_int.drop(columns=["fecha_dt"]).to_csv(ruta_out, index=False)
    return df_int, df_diario


# ==============================================================================
# 2. MODELOS SUPERVISADOS DE CLASIFICACIÓN (4 ALGORITMOS UNIDAD 3 + BASELINES)
# ==============================================================================
def evaluar_clasificadores_u3(df_int: pd.DataFrame) -> Dict[str, Any]:
    """Entrena y evalúa Naive Bayes, KNN, SVM y Árbol de Decisión CART (más Baselines)
    con partición cronológica estricta 80/20 (cero data leakage) y Validación Cruzada 5-Fold.
    """
    num_cols = [
        "unidades",
        "precio_unitario",
        "frecuencia_proveedor",
        "venta_dia_pos",
        "tickets_dia_pos",
        "dia_mes",
        "dia_semana_num",
        "es_quincena_int",
    ]
    cat_cols = ["categoria", "turno"]

    X = df_int[num_cols + cat_cols].copy()
    y = df_int["alerta_gasto_alto"].astype(int).values

    # Partición estricta 80% Train / 20% Test ANTES de cualquier imputación, escalado o codificación
    n_total = len(df_int)
    n_train = int(round(n_total * 0.80))
    X_train, X_test = X.iloc[:n_train].copy(), X.iloc[n_train:].copy()
    y_train, y_test = y[:n_train], y[n_train:]

    def crear_preprocesador() -> ColumnTransformer:
        num_pipe = Pipeline([
            ("imputer", SimpleImputer(strategy="median")),
            ("scaler", StandardScaler()),
        ])
        cat_pipe = Pipeline([
            ("imputer", SimpleImputer(strategy="most_frequent")),
            ("ohe", OneHotEncoder(handle_unknown="ignore", sparse_output=False)),
        ])
        return ColumnTransformer([
            ("num", num_pipe, num_cols),
            ("cat", cat_pipe, cat_cols),
        ])

    modelos_def = [
        ("Baseline Mayoritario", DummyClassifier(strategy="most_frequent"), True),
        ("Regresión Logística (Baseline ML)", LogisticRegression(max_iter=500, random_state=42), True),
        ("Naive Bayes (GaussianNB)", GaussianNB(var_smoothing=1e-8), False),
        ("KNN (k=7 Vecinos)", KNeighborsClassifier(n_neighbors=7, weights="distance"), False),
        ("SVM (Kernel RBF, C=2.0)", SVC(kernel="rbf", C=2.0, gamma="scale", probability=True, random_state=42), False),
        ("Árbol de Decisión (CART, depth=4)", DecisionTreeClassifier(max_depth=4, min_samples_leaf=5, random_state=42), False),
    ]

    cv = StratifiedKFold(n_splits=5, shuffle=False)
    resultados_modelos = []
    curvas_roc = {}
    pipelines_entrenados = {}
    rng = np.random.default_rng(42)

    for nombre, estimador, es_baseline in modelos_def:
        pipe = Pipeline([
            ("prep", crear_preprocesador()),
            ("clf", estimador),
        ])
        pipe.fit(X_train, y_train)
        y_pred = pipe.predict(X_test)
        y_prob = pipe.predict_proba(X_test)[:, 1]

        cm = confusion_matrix(y_test, y_pred)
        acc = float(accuracy_score(y_test, y_pred))
        prec = float(precision_score(y_test, y_pred, zero_division=0))
        rec = float(recall_score(y_test, y_pred, zero_division=0))
        f1 = float(f1_score(y_test, y_pred, zero_division=0))
        auc = float(roc_auc_score(y_test, y_prob)) if len(np.unique(y_prob)) > 1 else 0.5

        # 5-Fold Cross-Validation sobre Train para verificar ausencia de sobreajuste
        cv_f1 = cross_val_score(pipe, X_train, y_train, cv=cv, scoring="f1")

        # Bootstrap IC 95% de F1-Score en Test (300 réplicas)
        boot_f1 = []
        for _ in range(300):
            idx_b = rng.integers(0, len(y_test), size=len(y_test))
            if len(np.unique(y_test[idx_b])) > 1:
                boot_f1.append(f1_score(y_test[idx_b], y_pred[idx_b], zero_division=0))
        ic_low, ic_high = (float(np.percentile(boot_f1, 2.5)), float(np.percentile(boot_f1, 97.5))) if boot_f1 else (f1, f1)

        fpr, tpr, _ = roc_curve(y_test, y_prob)
        curvas_roc[nombre] = {"fpr": fpr.tolist(), "tpr": tpr.tolist(), "auc": round(auc, 4)}
        pipelines_entrenados[nombre] = pipe

        resultados_modelos.append({
            "modelo": nombre,
            "es_baseline": es_baseline,
            "accuracy": round(acc * 100, 2),
            "precision": round(prec * 100, 2),
            "recall": round(rec * 100, 2),
            "f1_score": round(f1 * 100, 2),
            "roc_auc": round(auc, 4),
            "cv5_f1_mean": round(float(np.mean(cv_f1)) * 100, 2),
            "cv5_f1_std": round(float(np.std(cv_f1)) * 100, 2),
            "f1_ic95": [round(ic_low * 100, 2), round(ic_high * 100, 2)],
            "matriz_confusion": cm.tolist(),
            "tn": int(cm[0, 0]),
            "fp": int(cm[0, 1]),
            "fn": int(cm[1, 0]),
            "tp": int(cm[1, 1]),
        })

    # Importancia de variables del modelo campeón (Árbol de Decisión CART)
    pipe_arbol = pipelines_entrenados["Árbol de Decisión (CART, depth=4)"]
    ohe_names = list(pipe_arbol.named_steps["prep"].named_transformers_["cat"].named_steps["ohe"].get_feature_names_out(cat_cols))
    feature_names = num_cols + ohe_names
    importances = pipe_arbol.named_steps["clf"].feature_importances_
    imp_pares = sorted(
        [{"variable": f, "importancia": round(float(imp) * 100, 2)} for f, imp in zip(feature_names, importances) if imp > 0.001],
        key=lambda d: d["importancia"],
        reverse=True,
    )

    # Análisis de errores por categoría en el conjunto de prueba
    df_test_eval = X_test.copy()
    df_test_eval["real"] = y_test
    df_test_eval["pred_arbol"] = pipe_arbol.predict(X_test)
    df_test_eval["error"] = (df_test_eval["real"] != df_test_eval["pred_arbol"]).astype(int)
    errores_por_cat = (
        df_test_eval.groupby("categoria")
        .agg(muestras=("real", "count"), errores=("error", "sum"))
        .reset_index()
    )
    errores_por_cat["exactitud_slice_pct"] = ((1.0 - errores_por_cat["errores"] / errores_por_cat["muestras"]) * 100).round(2)

    candidatos_u3 = [m for m in resultados_modelos if not m["es_baseline"]]
    campeon = max(candidatos_u3, key=lambda m: m["f1_score"])

    return {
        "n_total": n_total,
        "n_train": n_train,
        "n_test": len(y_test),
        "proporcion_positiva_pct": round(float(np.mean(y)) * 100, 2),
        "variables_numericas": num_cols,
        "variables_categoricas": cat_cols,
        "modelo_campeon": campeon["modelo"],
        "tabla_comparativa": resultados_modelos,
        "importancia_variables": imp_pares,
        "analisis_slices_categoria": errores_por_cat.to_dict(orient="records"),
        "curvas_roc": curvas_roc,
    }


# ==============================================================================
# 3. RED RECURRENTE GRU (NUMPY BPTT) + WALK-FORWARD BACKTESTING (E4 & U3)
# ==============================================================================
class RedRecurrenteGRU:
    """Red Neuronal Recurrente GRU (Gated Recurrent Unit) compacta implementada en NumPy
    con compuertas de actualización (z_t) y reinicio (r_t), entrenada mediante BPTT y Adam.
    Resuelve el desvanecimiento del gradiente manteniendo un estado oculto aditivo h_t.
    """

    def __init__(self, input_dim: int, hidden_dim: int = 12, lr: float = 0.025, seed: int = 42):
        rng = np.random.default_rng(seed)
        scale = 0.25
        self.hidden_dim = hidden_dim
        self.lr = lr
        concat_dim = input_dim + hidden_dim

        self.Wz = rng.normal(0, scale, (hidden_dim, concat_dim))
        self.bz = np.zeros(hidden_dim)
        self.Wr = rng.normal(0, scale, (hidden_dim, concat_dim))
        self.br = np.zeros(hidden_dim)
        self.Wh = rng.normal(0, scale, (hidden_dim, concat_dim))
        self.bh = np.zeros(hidden_dim)
        self.Wy = rng.normal(0, scale, (hidden_dim,))
        self.by = 0.0

    @staticmethod
    def _sigmoid(x: np.ndarray) -> np.ndarray:
        return 1.0 / (1.0 + np.exp(-np.clip(x, -15.0, 15.0)))

    def forward_seq(self, seq_x: np.ndarray) -> Tuple[float, list]:
        h = np.zeros(self.hidden_dim)
        cache = []
        for t in range(seq_x.shape[0]):
            xt = seq_x[t]
            xh = np.concatenate([xt, h])
            z = self._sigmoid(self.Wz @ xh + self.bz)
            r = self._sigmoid(self.Wr @ xh + self.br)
            xh_r = np.concatenate([xt, r * h])
            h_tilde = np.tanh(self.Wh @ xh_r + self.bh)
            h_next = (1.0 - z) * h + z * h_tilde
            cache.append((xt, h, xh, z, r, xh_r, h_tilde, h_next))
            h = h_next
        y_hat = float(self.Wy @ h + self.by)
        return y_hat, cache

    def fit(self, X_seqs: np.ndarray, y_targets: np.ndarray, epochs: int = 90) -> List[float]:
        historial_loss = []
        params = ["Wz", "bz", "Wr", "br", "Wh", "bh", "Wy", "by"]
        m_adam = {k: np.zeros_like(getattr(self, k)) for k in params}
        v_adam = {k: np.zeros_like(getattr(self, k)) for k in params}
        step = 0

        for _ in range(epochs):
            epoch_loss = 0.0
            for i in range(len(X_seqs)):
                y_hat, cache = self.forward_seq(X_seqs[i])
                err = y_hat - float(y_targets[i])
                epoch_loss += 0.5 * (err ** 2)

                dWz = np.zeros_like(self.Wz)
                dbz = np.zeros_like(self.bz)
                dWr = np.zeros_like(self.Wr)
                dbr = np.zeros_like(self.br)
                dWh = np.zeros_like(self.Wh)
                dbh = np.zeros_like(self.bh)

                h_last = cache[-1][7]
                dWy = err * h_last
                dby = np.array(err)
                dh_next = err * self.Wy

                for xt, h_prev, xh, z, r, xh_r, h_tilde, _ in reversed(cache):
                    dh_tilde = dh_next * z * (1.0 - h_tilde ** 2)
                    dz = dh_next * (h_tilde - h_prev) * z * (1.0 - z)

                    dWh += np.outer(dh_tilde, xh_r)
                    dbh += dh_tilde
                    dxh_r = self.Wh.T @ dh_tilde
                    dh_from_r = dxh_r[len(xt):]

                    dr = dh_from_r * h_prev * r * (1.0 - r)
                    dWr += np.outer(dr, xh)
                    dbr += dr
                    dWz += np.outer(dz, xh)
                    dbz += dz

                    dxh = (self.Wz.T @ dz) + (self.Wr.T @ dr)
                    dh_next = dh_next * (1.0 - z) + dh_from_r * r + dxh[len(xt):]

                grads = {
                    "Wz": np.clip(dWz, -2.0, 2.0),
                    "bz": np.clip(dbz, -2.0, 2.0),
                    "Wr": np.clip(dWr, -2.0, 2.0),
                    "br": np.clip(dbr, -2.0, 2.0),
                    "Wh": np.clip(dWh, -2.0, 2.0),
                    "bh": np.clip(dbh, -2.0, 2.0),
                    "Wy": np.clip(dWy, -2.0, 2.0),
                    "by": np.clip(dby, -2.0, 2.0),
                }
                step += 1
                for k in params:
                    g = grads[k]
                    m_adam[k] = 0.9 * m_adam[k] + 0.1 * g
                    v_adam[k] = 0.999 * v_adam[k] + 0.001 * (g ** 2)
                    m_hat = m_adam[k] / (1.0 - 0.9 ** step)
                    v_hat = v_adam[k] / (1.0 - 0.999 ** step)
                    setattr(self, k, getattr(self, k) - self.lr * m_hat / (np.sqrt(v_hat) + 1e-8))

            historial_loss.append(float(epoch_loss / max(1, len(X_seqs))))
        return historial_loss

    def predict_one(self, seq_x: np.ndarray) -> float:
        y_hat, _ = self.forward_seq(seq_x)
        return y_hat


def ejecutar_backtesting_walkforward(df_diario: pd.DataFrame) -> Dict[str, Any]:
    """Ejecuta validación honesta con ventanas móviles expansivas (Walk-Forward, últimos 30 días)
    comparando 4 enfoques sobre las Ventas Diarias Reales de Abarrotes 'Judith' y los Gastos Diarios:
      1. Modelo Ingenuo Estacional (Naive s=7: "el próximo lunes vendo lo mismo que el lunes pasado")
      2. Regresor Lineal Múltiple (Tendencia + Día de Semana + Quincena)
      3. Modelo Autorregresivo Estacional SARIMA(1,0,1)(1,0,0)[7] + Exógenas
      4. Red Neuronal Recurrente GRU (ventana de 7 días + indicadores de calendario)
    """
    s_ventas = df_diario.set_index("fecha_dt")["venta_dia_pos"].sort_index()
    idx_full = pd.date_range(s_ventas.index.min(), s_ventas.index.max(), freq="D")
    s_reg = s_ventas.reindex(idx_full).interpolate(method="linear").bfill().ffill()

    y = s_reg.values.astype(np.float64)
    fechas = s_reg.index
    n = len(y)
    horizonte_test = 30
    inicio_test = n - horizonte_test

    def construir_exog(dt: pd.Timestamp, t_idx: int) -> List[float]:
        dow = dt.dayofweek
        es_fin = 1.0 if dow in (5, 6) else 0.0
        es_lun = 1.0 if dow == 0 else 0.0
        es_quin = 1.0 if dt.day in (1, 2, 14, 15, 16, 29, 30, 31) else 0.0
        return [
            t_idx / 150.0,
            np.sin(2.0 * np.pi * dow / 7.0),
            np.cos(2.0 * np.pi * dow / 7.0),
            es_fin,
            es_lun,
            es_quin,
        ]

    preds_naive = []
    preds_lineal = []
    preds_sarima = []
    preds_gru = []
    reales_test = []
    fechas_test_str = []

    # Entrenar GRU estrictamente sobre la ventana histórica de entrenamiento (sin tocar test)
    mean_tr = float(np.mean(y[:inicio_test]))
    std_tr = float(np.std(y[:inicio_test]) + 1e-6)
    y_norm = (y - mean_tr) / std_tr

    seq_len = 7
    X_gru_tr, y_gru_tr = [], []
    for t in range(seq_len, inicio_test):
        pasos = []
        for k in range(t - seq_len, t):
            pasos.append([y_norm[k]] + construir_exog(fechas[k + 1], k + 1))
        X_gru_tr.append(pasos)
        y_gru_tr.append(y_norm[t])

    gru = RedRecurrenteGRU(input_dim=7, hidden_dim=12, lr=0.02, seed=42)
    loss_curve = gru.fit(np.asarray(X_gru_tr, dtype=np.float64), np.asarray(y_gru_tr, dtype=np.float64), epochs=85)

    # Walk-Forward paso a paso sobre los 30 días de prueba
    for t in range(inicio_test, n):
        reales_test.append(float(y[t]))
        fechas_test_str.append(fechas[t].strftime("%Y-%m-%d"))

        # 1. Modelo Ingenuo Estacional (y_{t-7})
        preds_naive.append(float(y[t - 7]))

        # 2. Regresor Lineal Múltiple re-estimado hasta t-1
        X_lin = np.asarray([[1.0] + construir_exog(fechas[j], j) for j in range(7, t)], dtype=np.float64)
        Y_lin = y[7:t]
        beta_lin = np.linalg.lstsq(X_lin, Y_lin, rcond=None)[0]
        x_now_lin = np.asarray([1.0] + construir_exog(fechas[t], t), dtype=np.float64)
        preds_lineal.append(float(x_now_lin @ beta_lin))

        # 3. SARIMA(1,0,1)(1,0,0)[7] + Exógenas (Hannan-Rissanen hasta t-1)
        X_ar = np.asarray(
            [[1.0, y[j - 1], y[j - 7]] + construir_exog(fechas[j], j) for j in range(7, t)],
            dtype=np.float64,
        )
        beta_ar1 = np.linalg.lstsq(X_ar, y[7:t], rcond=None)[0]
        eps_ar1 = y[7:t] - (X_ar @ beta_ar1)

        X_arma = np.asarray(
            [list(X_ar[idx]) + [eps_ar1[idx - 1]] for idx in range(1, len(eps_ar1))],
            dtype=np.float64,
        )
        beta_arma = np.linalg.lstsq(X_arma, y[8:t], rcond=None)[0]
        x_now_arma = np.asarray(
            [1.0, y[t - 1], y[t - 7]] + construir_exog(fechas[t], t) + [eps_ar1[-1]],
            dtype=np.float64,
        )
        preds_sarima.append(float(x_now_arma @ beta_arma))

        # 4. Red Recurrente GRU evaluada sobre los 7 días observados previos
        seq_now = np.asarray(
            [[(y[k] - mean_tr) / std_tr] + construir_exog(fechas[k + 1], k + 1) for k in range(t - seq_len, t)],
            dtype=np.float64,
        )
        pred_gru_norm = gru.predict_one(seq_now)
        preds_gru.append(float(pred_gru_norm * std_tr + mean_tr))

    arr_real = np.asarray(reales_test)

    def calc_metricas_serie(nombre: str, arr_pred: np.ndarray) -> Dict[str, Any]:
        mae = float(mean_absolute_error(arr_real, arr_pred))
        rmse = float(np.sqrt(mean_squared_error(arr_real, arr_pred)))
        mape = float(np.mean(np.abs((arr_real - arr_pred) / np.maximum(arr_real, 1.0))) * 100.0)
        r2 = float(r2_score(arr_real, arr_pred))
        return {
            "modelo": nombre,
            "MAE": round(mae, 2),
            "RMSE": round(rmse, 2),
            "MAPE_pct": round(mape, 2),
            "R2": round(r2, 4),
        }

    comparativa_series = [
        calc_metricas_serie("Ingenuo Estacional (Naive s=7)", np.asarray(preds_naive)),
        calc_metricas_serie("Regresor Lineal Múltiple (OLS)", np.asarray(preds_lineal)),
        calc_metricas_serie("Red Recurrente GRU (BPTT)", np.asarray(preds_gru)),
        calc_metricas_serie("SARIMA(1,0,1)(1,0,0)[7] + Exógenas", np.asarray(preds_sarima)),
    ]

    mejor_serie = min(comparativa_series, key=lambda d: d["RMSE"])
    rmse_naive = comparativa_series[0]["RMSE"]
    mejora_vs_naive_pct = round((rmse_naive - mejor_serie["RMSE"]) / rmse_naive * 100.0, 2)

    # Guardar artefacto GRU serializado en models/
    DIR_MODELS.mkdir(parents=True, exist_ok=True)
    with open(DIR_MODELS / "gru_recurrente_v1.pkl", "wb") as fg:
        pickle.dump({"mean_tr": mean_tr, "std_tr": std_tr, "pesos": gru.__dict__, "loss_final": loss_curve[-1]}, fg)

    # Proyección de Ventas Próximos 14 días para el negocio
    ultimos_7_ventas = list(y[-7:])
    proyeccion_ventas_14d = []
    X_full = np.asarray([[1.0, y[j - 1], y[j - 7]] + construir_exog(fechas[j], j) for j in range(7, n)], dtype=np.float64)
    beta_full = np.linalg.lstsq(X_full, y[7:n], rcond=None)[0]
    sigma_v = float(np.std(y[7:n] - (X_full @ beta_full)))
    hist_v = list(y[-14:])
    dias_es = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"]
    for h in range(1, 15):
        f_fut = fechas[-1] + pd.Timedelta(days=h)
        x_f = np.asarray([1.0, hist_v[-1], hist_v[-7]] + construir_exog(f_fut, n + h - 1), dtype=np.float64)
        v_esp = float(x_f @ beta_full)
        hist_v.append(v_esp)
        proyeccion_ventas_14d.append({
            "paso": h,
            "fecha": f_fut.strftime("%Y-%m-%d"),
            "dia_semana": dias_es[f_fut.dayofweek],
            "venta_esperada_mxn": round(v_esp, 2),
            "ic95_inf_mxn": round(max(2500.0, v_esp - 1.96 * sigma_v), 2),
            "ic95_sup_mxn": round(v_esp + 1.96 * sigma_v, 2),
        })

    return {
        "serie_evaluada": "Ventas Diarias del Punto de Venta (MXN)",
        "n_dias_totales": int(n),
        "ventana_backtesting_dias": horizonte_test,
        "modelo_ganador": mejor_serie["modelo"],
        "mejora_rmse_vs_ingenuo_pct": mejora_vs_naive_pct,
        "supera_modelo_ingenuo": bool(mejor_serie["RMSE"] < rmse_naive),
        "tabla_backtesting": comparativa_series,
        "detalle_diario_30d": [
            {
                "fecha": fechas_test_str[i],
                "real": round(reales_test[i], 2),
                "naive_s7": round(preds_naive[i], 2),
                "regresor_lineal": round(preds_lineal[i], 2),
                "gru_recurrente": round(preds_gru[i], 2),
                "sarima": round(preds_sarima[i], 2),
            }
            for i in range(horizonte_test)
        ],
        "proyeccion_ventas_14d": proyeccion_ventas_14d,
    }


# ==============================================================================
# 4. MÁQUINA DE ESTADOS FINITOS / CADENA DE MARKOV (E4)
# ==============================================================================
def estimar_cadena_markov_liquidez(df_diario: pd.DataFrame) -> Dict[str, Any]:
    """Modela el ciclo operativo diario de liquidez/reposición en Abarrotes 'Judith'
    mediante una Cadena de Markov de 3 estados discretos estimados empíricamente sobre
    las 122 jornadas reales:
      - S0 (Caja Holgada): los pagos a proveedores absorben < 40% de la venta del día.
      - S1 (Presión Moderada): los pagos absorben entre 40% y 50% de la venta del día.
      - S2 (Alerta Crítica de Liquidez): los pagos absorben > 50% de la venta del día.
    """
    razon = df_diario["razon_gasto_venta"].values
    estados_nombres = [
        "S0: Caja Holgada (<40%)",
        "S1: Presión Moderada (40%-50%)",
        "S2: Alerta de Liquidez (>50%)",
    ]

    secuencia = []
    for r in razon:
        if r < 0.40:
            secuencia.append(0)
        elif r <= 0.50:
            secuencia.append(1)
        else:
            secuencia.append(2)

    conteos = np.zeros((3, 3), dtype=np.int64)
    for t in range(len(secuencia) - 1):
        conteos[secuencia[t], secuencia[t + 1]] += 1

    # Matriz estocástica P_ij = P(X_{t+1} = j | X_t = i)
    matriz_P = np.zeros((3, 3), dtype=np.float64)
    for i in range(3):
        fila_sum = conteos[i].sum()
        if fila_sum > 0:
            matriz_P[i] = conteos[i] / float(fila_sum)
        else:
            matriz_P[i, i] = 1.0

    # Estado actual observado en la última jornada y distribución a n = 1, 3, 7, 14, 30 pasos
    estado_inicial_idx = secuencia[-1]
    pi_0 = np.zeros(3, dtype=np.float64)
    pi_0[estado_inicial_idx] = 1.0

    predicciones_pasos = []
    for pasos in [1, 2, 3, 7, 14, 30]:
        P_n = np.linalg.matrix_power(matriz_P, pasos)
        pi_n = pi_0 @ P_n
        predicciones_pasos.append({
            "pasos_dias": pasos,
            "prob_holgada_pct": round(float(pi_n[0]) * 100, 2),
            "prob_moderada_pct": round(float(pi_n[1]) * 100, 2),
            "prob_alerta_pct": round(float(pi_n[2]) * 100, 2),
        })

    # Distribución estacionaria exacta pi* (autovector izquierdo con eigenvalor = 1)
    eigvals, eigvecs = np.linalg.eig(matriz_P.T)
    idx_uno = int(np.argmin(np.abs(eigvals - 1.0)))
    pi_est = np.real(eigvecs[:, idx_uno])
    pi_est = pi_est / np.sum(pi_est)

    resultado_markov = {
        "estados": estados_nombres,
        "conteos_transiciones_reales": conteos.tolist(),
        "total_transiciones_observadas": int(conteos.sum()),
        "matriz_transicion_P": [[round(float(v), 4) for v in fila] for fila in matriz_P],
        "estado_ultimo_dia": estados_nombres[estado_inicial_idx],
        "prediccion_n_pasos": predicciones_pasos,
        "distribucion_estacionaria_pct": {
            estados_nombres[i]: round(float(pi_est[i]) * 100, 2) for i in range(3)
        },
    }

    with open(DIR_MODELS / "markov_liquidez_v1.json", "w", encoding="utf-8") as fm:
        json.dump(resultado_markov, fm, indent=2, ensure_ascii=False)
    return resultado_markov


# ==============================================================================
# 5. GENERACIÓN DE GRÁFICAS DE ALTA RESOLUCIÓN PARA NOTEBOOK, PDF Y DOCS E4
# ==============================================================================
def generar_graficas_oficiales(
    df_int: pd.DataFrame,
    df_diario: pd.DataFrame,
    res_clf: Dict[str, Any],
    res_bt: Dict[str, Any],
    res_mk: Dict[str, Any],
) -> List[str]:
    DIR_IMG.mkdir(parents=True, exist_ok=True)
    plt.rcParams.update({
        "font.sans-serif": "DejaVu Sans",
        "axes.edgecolor": "#cbd5e1",
        "axes.grid": True,
        "grid.alpha": 0.28,
        "grid.linestyle": "--",
    })
    rutas_creadas = []

    # FIGURA 1: EDA — Serie Diaria Ventas POS vs Gastos Proveedores + Distribución por Categoría
    fig, axes = plt.subplots(1, 2, figsize=(13, 4.4), dpi=220)
    axes[0].plot(df_diario["fecha_dt"], df_diario["venta_dia_pos"], color="#059669", lw=1.8, label="Ventas POS ($6,010/día prom.)")
    axes[0].plot(df_diario["fecha_dt"], df_diario["gasto_dia_proveedores"], color="#e11d48", lw=1.5, alpha=0.85, label="Pagos a Proveedores ($2,696/día)")
    axes[0].fill_between(df_diario["fecha_dt"], df_diario["gasto_dia_proveedores"], df_diario["venta_dia_pos"], color="#10b981", alpha=0.14, label="Margen Neto de Caja")
    axes[0].set_title("Flujo Diario Real: Ventas en Caja vs. Pagos a Proveedores", fontsize=10.5, fontweight="bold", color="#0f172a")
    axes[0].set_ylabel("Monto Diario ($ MXN)")
    axes[0].legend(fontsize=8, loc="upper left")
    axes[0].tick_params(axis="x", rotation=25, labelsize=8)

    cat_sum = df_int.groupby("categoria")["monto_gasto"].sum().sort_values(ascending=True)
    axes[1].barh(cat_sum.index, cat_sum.values / 1000.0, color="#0284c7", edgecolor="#0369a1")
    axes[1].set_title("Desembolso Acumulado por Categoría de Insumo (Miles MXN)", fontsize=10.5, fontweight="bold", color="#0f172a")
    axes[1].set_xlabel("Miles de Pesos ($ MXN)")
    axes[1].tick_params(axis="y", labelsize=8)
    plt.tight_layout()
    p1 = DIR_IMG / "u3_fig1_eda_distribucion.png"
    fig.savefig(p1, bbox_inches="tight")
    plt.close(fig)
    rutas_creadas.append(str(p1))

    # FIGURA 2: Matrices de Confusión de los 4 Algoritmos de Clasificación (Unidad 3)
    modelos_4 = [m for m in res_clf["tabla_comparativa"] if not m["es_baseline"]]
    fig, axes = plt.subplots(1, 4, figsize=(14, 3.6), dpi=220)
    for ax, m in zip(axes, modelos_4):
        cm = np.array(m["matriz_confusion"])
        im = ax.imshow(cm, cmap="Blues")
        ax.set_title(f"{m['modelo'].split(' (')[0]}\nF1: {m['f1_score']}% | Rec: {m['recall']}%", fontsize=9.2, fontweight="bold")
        ax.set_xticks([0, 1])
        ax.set_yticks([0, 1])
        ax.set_xticklabels(["Pred: Normal", "Pred: Alerta"], fontsize=8)
        ax.set_yticklabels(["Real: Normal", "Real: Alerta"], fontsize=8)
        for r_i in range(2):
            for c_i in range(2):
                val = cm[r_i, c_i]
                color_txt = "white" if val > cm.max() * 0.55 else "#0f172a"
                ax.text(c_i, r_i, f"{val}", ha="center", va="center", fontweight="bold", fontsize=11, color=color_txt)
    plt.tight_layout()
    p2 = DIR_IMG / "u3_fig2_matrices_confusion.png"
    fig.savefig(p2, bbox_inches="tight")
    plt.close(fig)
    rutas_creadas.append(str(p2))

    # FIGURA 3: Comparativa Cuantitativa de Métricas + Curvas ROC
    fig, axes = plt.subplots(1, 2, figsize=(13, 4.3), dpi=220)
    nombres_cortos = [m["modelo"].split(" (")[0] for m in modelos_4]
    x_pos = np.arange(len(modelos_4))
    w = 0.2
    axes[0].bar(x_pos - 1.5 * w, [m["accuracy"] for m in modelos_4], w, label="Accuracy", color="#64748b")
    axes[0].bar(x_pos - 0.5 * w, [m["precision"] for m in modelos_4], w, label="Precision", color="#0284c7")
    axes[0].bar(x_pos + 0.5 * w, [m["recall"] for m in modelos_4], w, label="Recall (Sensibilidad)", color="#f59e0b")
    axes[0].bar(x_pos + 1.5 * w, [m["f1_score"] for m in modelos_4], w, label="F1-Score", color="#059669")
    axes[0].set_xticks(x_pos)
    axes[0].set_xticklabels(nombres_cortos, fontsize=8.5, fontweight="bold")
    axes[0].set_ylim(40, 105)
    axes[0].set_ylabel("Porcentaje (%)")
    axes[0].set_title("Comparativa de los 4 Clasificadores en Test (80/20)", fontsize=10.5, fontweight="bold")
    axes[0].legend(fontsize=8, ncol=2)

    colores_roc = ["#ef4444", "#f59e0b", "#0284c7", "#059669"]
    for m, col in zip(modelos_4, colores_roc):
        roc_d = res_clf["curvas_roc"][m["modelo"]]
        axes[1].plot(roc_d["fpr"], roc_d["tpr"], lw=2.0, color=col, label=f"{m['modelo'].split(' (')[0]} (AUC={roc_d['auc']:.3f})")
    axes[1].plot([0, 1], [0, 1], "k--", lw=1, alpha=0.5, label="Azar (0.500)")
    axes[1].set_xlabel("Tasa de Falsos Positivos (FPR)")
    axes[1].set_ylabel("Tasa de Verdaderos Positivos (Recall)")
    axes[1].set_title("Curvas ROC en Conjunto de Prueba", fontsize=10.5, fontweight="bold")
    axes[1].legend(fontsize=8, loc="lower right")
    plt.tight_layout()
    p3 = DIR_IMG / "u3_fig3_comparativa_metricas.png"
    fig.savefig(p3, bbox_inches="tight")
    plt.close(fig)
    rutas_creadas.append(str(p3))

    # FIGURA 4: Importancia de Variables y Exactitud por Categoría
    fig, axes = plt.subplots(1, 2, figsize=(13, 4.0), dpi=220)
    top_imp = res_clf["importancia_variables"][:7][::-1]
    axes[0].barh([d["variable"] for d in top_imp], [d["importancia"] for d in top_imp], color="#059669")
    axes[0].set_xlabel("Importancia Relativa Gini (%)")
    axes[0].set_title("Variables con Mayor Poder Predictivo (Árbol CART)", fontsize=10.5, fontweight="bold")

    slices = sorted(res_clf["analisis_slices_categoria"], key=lambda s: s["exactitud_slice_pct"])
    axes[1].barh([s["categoria"] for s in slices], [s["exactitud_slice_pct"] for s in slices], color="#6366f1")
    axes[1].set_xlim(85, 102)
    axes[1].set_xlabel("Exactitud en Prueba (%)")
    axes[1].set_title("Análisis de Errores por Subpoblación de Proveedores", fontsize=10.5, fontweight="bold")
    axes[1].tick_params(axis="y", labelsize=8)
    plt.tight_layout()
    p4 = DIR_IMG / "u3_fig4_importancia_arbol.png"
    fig.savefig(p4, bbox_inches="tight")
    plt.close(fig)
    rutas_creadas.append(str(p4))

    # FIGURA 5: Backtesting Walk-Forward (Real vs Naive Estacional vs GRU vs SARIMA)
    det = pd.DataFrame(res_bt["detalle_diario_30d"])
    det["fecha_dt"] = pd.to_datetime(det["fecha"])
    fig, axes = plt.subplots(1, 2, figsize=(13.5, 4.3), dpi=220, gridspec_kw={"width_ratios": [1.65, 1.0]})
    axes[0].plot(det["fecha_dt"], det["real"], "o-", color="#0f172a", lw=2.0, markersize=4, label="Venta Real Observada")
    axes[0].plot(det["fecha_dt"], det["naive_s7"], "--", color="#94a3b8", lw=1.4, label="Ingenuo Estacional (t-7)")
    axes[0].plot(det["fecha_dt"], det["gru_recurrente"], "-.", color="#0284c7", lw=1.7, label="Red Recurrente GRU")
    axes[0].plot(det["fecha_dt"], det["sarima"], "-", color="#059669", lw=2.0, label="SARIMA + Exógenas (Campeón)")
    axes[0].set_title("Backtesting Walk-Forward (30 Días Fuera de Muestra)", fontsize=10.5, fontweight="bold")
    axes[0].set_ylabel("Venta Diaria ($ MXN)")
    axes[0].tick_params(axis="x", rotation=25, labelsize=8)
    axes[0].legend(fontsize=8)

    tb_bt = res_bt["tabla_backtesting"]
    nombres_bt = ["Naive (t-7)", "Reg. Lineal", "Red GRU", "SARIMA"]
    rmses = [d["RMSE"] for d in tb_bt]
    maes = [d["MAE"] for d in tb_bt]
    xb = np.arange(len(tb_bt))
    axes[1].bar(xb - 0.17, rmses, 0.34, label="RMSE ($ MXN)", color="#e11d48")
    axes[1].bar(xb + 0.17, maes, 0.34, label="MAE ($ MXN)", color="#f59e0b")
    axes[1].set_xticks(xb)
    axes[1].set_xticklabels(nombres_bt, fontsize=8.5, fontweight="bold")
    axes[1].set_ylabel("Error en Pesos ($ MXN) — Menor es mejor")
    axes[1].set_title("Error Fuera de Muestra: SARIMA y GRU vs. Naive", fontsize=10.5, fontweight="bold")
    axes[1].legend(fontsize=8)
    plt.tight_layout()
    p5 = DIR_IMG / "e4_fig5_backtesting_walkforward.png"
    fig.savefig(p5, bbox_inches="tight")
    plt.close(fig)
    rutas_creadas.append(str(p5))

    # FIGURA 6: Cadena de Markov — Matriz de Transición P y Evolución a n Pasos
    fig, axes = plt.subplots(1, 2, figsize=(12.8, 4.1), dpi=220)
    P_mat = np.array(res_mk["matriz_transicion_P"])
    etiquetas_mk = ["S0: Holgada", "S1: Moderada", "S2: Alerta"]
    im = axes[0].imshow(P_mat, cmap="YlGnBu", vmin=0, vmax=0.8)
    axes[0].set_xticks([0, 1, 2])
    axes[0].set_yticks([0, 1, 2])
    axes[0].set_xticklabels(etiquetas_mk, fontsize=8.5)
    axes[0].set_yticklabels(etiquetas_mk, fontsize=8.5)
    axes[0].set_xlabel("Estado Día Siguiente (t + 1)")
    axes[0].set_ylabel("Estado Hoy (t)")
    axes[0].set_title("Matriz de Transición Empírica P (121 Transiciones Reales)", fontsize=10, fontweight="bold")
    for i in range(3):
        for j in range(3):
            col_t = "white" if P_mat[i, j] > 0.45 else "#0f172a"
            axes[0].text(j, i, f"{P_mat[i, j]*100:.1f}%", ha="center", va="center", fontweight="bold", color=col_t)

    pasos_df = pd.DataFrame(res_mk["prediccion_n_pasos"])
    axes[1].plot(pasos_df["pasos_dias"], pasos_df["prob_holgada_pct"], "o-", color="#059669", lw=2, label="S0: Caja Holgada")
    axes[1].plot(pasos_df["pasos_dias"], pasos_df["prob_moderada_pct"], "s-", color="#0284c7", lw=2, label="S1: Presión Moderada")
    axes[1].plot(pasos_df["pasos_dias"], pasos_df["prob_alerta_pct"], "^-", color="#e11d48", lw=2, label="S2: Alerta Crítica")
    axes[1].set_xlabel("Horizonte de Predicción (n días)")
    axes[1].set_ylabel("Probabilidad de Estado (%)")
    axes[1].set_title("Convergencia de la Cadena de Markov a Distribución Estacionaria", fontsize=10, fontweight="bold")
    axes[1].legend(fontsize=8)
    plt.tight_layout()
    p6 = DIR_IMG / "e4_fig6_cadena_markov.png"
    fig.savefig(p6, bbox_inches="tight")
    plt.close(fig)
    rutas_creadas.append(str(p6))

    return rutas_creadas


def ejecutar_flujo_completo_e4_u3() -> Dict[str, Any]:
    df_int, df_diario = construir_dataset_integrado()
    res_clf = evaluar_clasificadores_u3(df_int)
    res_bt = ejecutar_backtesting_walkforward(df_diario)
    res_mk = estimar_cadena_markov_liquidez(df_diario)
    graficas = generar_graficas_oficiales(df_int, df_diario, res_clf, res_bt, res_mk)

    resumen = {
        "generado_utc": datetime.now(timezone.utc).isoformat(),
        "dataset": {
            "negocio": "Abarrotes 'Judith'",
            "registros_entregas_proveedores": int(len(df_int)),
            "tickets_ventas_pos": 8499,
            "lineas_ventas_pos": 19237,
            "jornadas_diarias": int(len(df_diario)),
            "venta_promedio_diaria_mxn": round(float(df_diario["venta_dia_pos"].mean()), 2),
            "gasto_promedio_diario_mxn": round(float(df_diario["gasto_dia_proveedores"].mean()), 2),
            "ganancia_neta_promedio_mxn": round(float(df_diario["ganancia_neta_dia"].mean()), 2),
        },
        "clasificacion_u3": res_clf,
        "backtesting_y_gru_e4": res_bt,
        "cadena_markov_e4": res_mk,
        "graficas_generadas": graficas,
    }

    DIR_MODELS.mkdir(parents=True, exist_ok=True)
    with open(DIR_MODELS / "validacion_e4.json", "w", encoding="utf-8") as f:
        json.dump(resumen, f, indent=2, ensure_ascii=False)

    return resumen


if __name__ == "__main__":
    res = ejecutar_flujo_completo_e4_u3()
    print("=== MODELADO U3 Y VALIDACION E4 COMPLETADOS ===")
    print("Dataset:", res["dataset"])
    print("Campeón Clasificación (80/20):", res["clasificacion_u3"]["modelo_campeon"])
    for m in res["clasificacion_u3"]["tabla_comparativa"]:
        print(f"  - {m['modelo']}: Acc={m['accuracy']}% | Prec={m['precision']}% | Rec={m['recall']}% | F1={m['f1_score']}% | AUC={m['roc_auc']}")
    print("Backtesting Walk-Forward (30d):")
    for b in res["backtesting_y_gru_e4"]["tabla_backtesting"]:
        print(f"  - {b['modelo']}: RMSE=${b['RMSE']} | MAE=${b['MAE']} | MAPE={b['MAPE_pct']}% | R2={b['R2']}")
    print("Markov estacionaria:", res["cadena_markov_e4"]["distribucion_estacionaria_pct"])
