# E4 · Blindaje: Confianza a Prueba de Ataques
> **AbarrotesIQ — Responsabilidad Compartida, VPC Privada (Solo 443), Cifrado KMS/TLS/SHA-256, Protección API + Rate Limit, Auditoría DevSecOps (6 Hallazgos Corregidos), Matriz de 10 Riesgos IA/Cloud, Backtesting Walk-Forward, Red Recurrente GRU y Cadena de Markov**

**Proyecto Integrador DATA STARTUP**  
**Materias:** Cómputo en la Nube (Unidad 4, temas 4.1 a 4.4) × Analítica de Datos (Unidad 3, temas 3.3 y 3.4 + Validación de Modelos)  
**Autor (Cloud Lead & Data Lead):** Adolfo Angel Solis Hernández (`@AngelS0lis`)  
**Cliente Aliado Real:** **Abarrotes "Judith"**  
**Presupuesto de Nube:** **\$0.00 MXN / \$0.00 USD** (100% Free Tier y recursos sin cargo fijo)  
**Etiqueta de entrega:** `e4`

---

## 1. Modelo de Responsabilidad Compartida y Defensa en Profundidad (Tríada CIA)

En cumplimiento de la **Tríada CIA** (*Confidencialidad, Integridad y Disponibilidad*) y estándares **ISO/IEC 27001**, **CIS AWS Foundations Benchmark** y la **LFPDPPP** (anonimización total de clientes en tickets), desglosamos qué protege **AWS** (*Seguridad DE la nube*) y qué protegemos **nosotros** (*Seguridad EN la nube*):

| Componente de Arquitectura | Protegido por AWS (Proveedor Cloud) | Protegido por el Equipo AbarrotesIQ (Cliente) |
| :--- | :--- | :--- |
| **Data Lake y Hosting (`Amazon S3`)** | Seguridad física de centros de datos, durabilidad `99.999999999%`, infraestructura de almacenamiento de objetos. | Bloqueo público en Data Lake (`PublicAccessBlock`), política `RechazarTransporteSinCifrarTLS` (`aws:SecureTransport=false`), separación `raw/` vs `clean/` y canal sincronizado con entropía `SHA-256` de 256 bits. |
| **Red y Perímetro (`Amazon VPC + SG`)** | Aislamiento físico/virtual de la red SDN *Nitro* y mitigación DDoS volumétrica base (*AWS Shield Standard*). | Diseño de subredes privadas (`10.20.10.0/24`, `10.20.20.0/24`), exposición **exclusiva del puerto `443` HTTPS**, cierre total de `SSH 22` y base de datos sin IP pública ([`security_e4.tf`](file:///c:/Users/angel/TecNM/Computo%20en%20la%20Nube/pointsale/infra/terraform/security_e4.tf)). |
| **Microservicios (`FastAPI` / Contenedores)** | Parches del hipervisor host y aislamiento del runtime en Lambda/Fargate. | Imágenes *multi-stage* `python:3.11-slim` corriendo bajo usuario sin privilegios `appuser` (`UID 10001`), autenticación `X-API-Key` (`hmac.compare_digest`), *Rate Limiting* (`HTTP 429`) y cabeceras `HSTS` ([`security_middleware.py`](file:///c:/Users/angel/TecNM/Computo%20en%20la%20Nube/pointsale/services/security_middleware.py)). |
| **Secretos, Cifrado e Identidad (`IAM + KMS + SSM`)** | Módulos criptográficos de hardware (*FIPS 140-3 HSM*) de AWS KMS y motor global de evaluación de políticas IAM. | Políticas IAM de mínimo privilegio sin comodines (`*`), secretos en `AWS SSM Parameter Store SecureString` cifrados con KMS (`$0.00`), MFA en cuenta raíz y hashes `SHA-256` con sal para acceso al POS ([`authCrypto.ts`](file:///c:/Users/angel/TecNM/Computo%20en%20la%20Nube/pointsale/src/utils/authCrypto.ts)). |
| **Modelos de IA y Apps Nativas (`Windows .exe` / `Android .apk`)** | No aplica (responsabilidad 100% de aplicación). | Reglas anti-envenenamiento en ingesta (`HTTP 422`), partición sin fuga de datos, persistencia local *Offline-First* atómica (`.tmp` $\rightarrow$ `base_local_pos.json`) y cumplimiento LFPDPPP (cero datos personales en tickets). |

---

## 2. Red Privada, Cifrado KMS/TLS y Protección del API (Nube · 55 pts)

### 2.1 Red Privada y Cortafuegos: Solo Puerto `443` y Base de Datos Privada (20 pts)
Definido declarativamente en [`infra/terraform/security_e4.tf`](file:///c:/Users/angel/TecNM/Computo%20en%20la%20Nube/pointsale/infra/terraform/security_e4.tf) manteniendo **costo \$0.00 USD** (VPC, Subnets, Internet Gateway y Security Groups no generan cargos en AWS):
* **VPC Aislada (`10.20.0.0/16`):** Dividida en tres zonas de confianza:
  1. `10.20.1.0/24` (*Borde HTTPS*): Security Group `borde_https_443` que acepta únicamente conexiones `TCP 443` (`TLS`). **El puerto `22` (`SSH`) está completamente cerrado (`0` reglas de entrada).**
  2. `10.20.10.0/24` (*Subred Privada de Microservicios*): Security Group `microservicios_internos` que solo acepta tráfico proveniente del Security Group `borde_https_443` (`source_security_group_id`).
  3. `10.20.20.0/24` (*Subred Privada de Datos*): Security Group `bd_postgresql_privada` con `map_public_ip_on_launch = false` (**sin IP pública**), permitiendo el puerto `5432` exclusivamente desde `microservicios_internos`.

### 2.2 Cifrado en Reposo, en Tránsito y Gestión de Secretos (25 pts)
* **Cifrado Simétrico vs. Asimétrico y TLS:**
  * *En tránsito (`TLS 1.2 / 1.3`):* Emplea **cifrado asimétrico** (*ECDHE / RSA*) durante el *handshake* para autenticar al servidor e intercambiar llaves efímeras con *Perfect Forward Secrecy*, y luego conmuta a **cifrado simétrico** (`AES-256-GCM`) para transmitir los paquetes a alta velocidad. En `security_e4.tf` la política `RechazarTransporteSinCifrarTLS` bloquea cualquier petición con `"aws:SecureTransport": "false"`.
  * *En reposo (`AES-256` / `AWS KMS`):* Los buckets S3 (`abarrotesiq-datalake-judith` y `audit-logs`) cifran cada objeto en disco con llaves administradas; los secretos de API se resguardan en **`AWS SSM Parameter Store` (`SecureString` cifrado con llave KMS `aws/ssm`)**, que ofrece cifrado KMS **100% gratuito (`$0.00 USD/mes`)** frente a los \$0.40 USD/mes por secreto de Secrets Manager (decisión FinOps documentada).
  * *Cero contraseñas en código:* Ni en el backend ni en las aplicaciones Web/Windows/Android existen contraseñas en texto plano; las credenciales del POS se validan localmente contra hashes `SHA-256` con sal (`aj_user_v1`, `aj_pass_v1`, `aj_pin_v1`).

### 2.3 Protección del API: Autenticación por Token y Rate Limiting (10 pts)
Implementado en [`services/security_middleware.py`](file:///c:/Users/angel/TecNM/Computo%20en%20la%20Nube/pointsale/services/security_middleware.py) y activo en `ingesta` y `modelos`:
* **Autenticación en tiempo constante:** Verifica la cabecera `X-API-Key` o `Authorization: Bearer <token>` usando `hmac.compare_digest` (inmune a ataques de temporización / *timing attacks*), respondiendo `401 Unauthorized` ante credenciales inválidas.
* **Límite de peticiones (*Sliding Window Rate Limiter*):** Controla el número de solicitudes por minuto por cliente/IP (`ABARROTES_RATE_LIMIT_PER_MIN = 60`), devolviendo `429 Too Many Requests` con cabecera `Retry-After: 60` ante intentos de abuso o *scraping* del modelo.

---

## 3. Auditoría de Seguridad: 6 Hallazgos Reales Corregidos con Evidencia (Nube · 30 pts)

El script reproducible [`services/auditoria_seguridad_e4.py`](file:///c:/Users/angel/TecNM/Computo%20en%20la%20Nube/pointsale/services/auditoria_seguridad_e4.py) audita `75` archivos del repositorio, los `4` `Dockerfile`s y los módulos de Terraform, generando la evidencia verificable en [`data/clean/reporte_auditoria_e4.json`](file:///c:/Users/angel/TecNM/Computo%20en%20la%20Nube/pointsale/data/clean/reporte_auditoria_e4.json):

| ID | Severidad | Componente Auditado | Evidencia ANTES (Vulnerabilidad) | Corrección Aplicada | Evidencia DESPUÉS (Verificado) |
| :---: | :---: | :--- | :--- | :--- | :--- |
| **HAL-01** | **CRÍTICA** | Autenticación POS y Secretos Git | Perfiles iniciales tenían PINs de ejemplo visibles y sin compuerta cifrada de acceso. | Hashing `SHA-256` con sal en `authCrypto.ts`; `.env*` aislado en `.gitignore`. | **`0` secretos expuestos** en 75 archivos escaneados (`estado: APROBADO`). |
| **HAL-02** | **ALTA** | Microservicios FastAPI (`ingesta` y `modelos`) | Endpoints `POST /ingesta/*` y `/clasificar` abiertos sin token ni cuota por cliente. | `BlindajeAPIMiddleware`: `hmac.compare_digest` (`401`), ventana deslizante (`429`) y cabeceras `HSTS` / `DENY`. | Pruebas automatizadas confirman bloqueo `401` y `429` en `test_blindaje_e4.py`. |
| **HAL-03** | **ALTA** | Validación de Entrada (`ingesta/main.py`) | Permitía montos extremos ($50,000) o cadenas con prefijos `=CMD|...` (*CSV Injection*). | `validar_registro_antipoisoning()` bloquea prefijos `=+-@|%`, montos `> $15,000` y años fuera de rango. | Rechazo inmediato `HTTP 422` antes de tocar `raw/` o la cola `SQS`. |
| **HAL-04** | **MEDIA** | Contenedores Docker (`services/*/Dockerfile`) | Riesgo de ejecución como `root` (`UID 0`) e imágenes pesadas con herramientas de compilación. | Construcción *multi-stage* sobre `python:3.11-slim` y ejecución con usuario sin privilegios `appuser` (`UID 10001`). | **4/4 contenedores** cumplen estándar no-root y `HEALTHCHECK` activo. |
| **HAL-05** | **ALTA** | Red y Almacenamiento IaC (`security_e4.tf`) | Faltaba política explícita de rechazo HTTP plano en Data Lake y subred privada aislada de BD. | Política S3 `aws:SecureTransport=false` (`Deny`), VPC privada `5432` sin IP pública y SG exclusivo `443`. | Validado en auditoría IaC (`s3_cifrado_transito_tls_obligatorio: true`). |
| **HAL-06** | **MEDIA** | Trazabilidad y Continuidad Operativa | Sin bitácora centralizada de eventos cloud ni respaldo local ante cortes de internet en tienda. | `aws_cloudtrail` con validación de integridad de logs (`$0.00`) + motor *Offline-First* local en disco/IndexedDB. | Bitácora activa en código e IaC; `0` ventas perdidas en desconexión. |

---

## 4. Matriz de Riesgos de Probabilidad × Impacto (10 Riesgos Cloud + IA) — 15 pts

Escala de 1 (Bajo) a 5 (Crítico), donde $\text{Nivel} = \text{Probabilidad} \times \text{Impacto}$:

| # | Categoría | Riesgo Identificado | Prob. | Imp. | Nivel ($P\times I$) | Mitigación Concreta Implementada en AbarrotesIQ |
| :---: | :---: | :--- | :---: | :---: | :---: | :--- |
| **R1** | **IA · Ingesta** | **Envenenamiento de datos (*Data Poisoning*):** inyección de notas falsas de \$45,000 MXN para distorsionar `SARIMA` y `CART`. | 3 | 5 | **15 (Alto)** | Filtro determinista `validar_registro_antipoisoning` (`HTTP 422`) + recorte intercuartílico IQR en el worker antes de escribir en `clean/`. |
| **R2** | **IA · Privacidad** | **Fuga de datos de entrenamiento o clientes:** exposición de nombres/teléfonos o robo de datasets en S3. | 2 | 5 | **10 (Medio)** | Anonimización total en origen (tickets sin nombres de clientes conforme LFPDPPP) + `PublicAccessBlock` total en `abarrotesiq-datalake-judith`. |
| **R3** | **IA · Producción** | **Deriva de datos y del modelo (*Data & Concept Drift*):** inflación en precios de insumos (p. ej. alza en harina/maíz) desplazando el umbral $Q_3$. | 4 | 4 | **16 (Crítico)** | Recálculo automático del cuantil $Q_3$ y monitoreo del `MAPE` en *Walk-Forward*; reentrenamiento programado cuando `MAPE > 8%`. |
| **R4** | **IA · API** | **Abuso del endpoint de inferencia (*Model DoS / Scraping*):** ráfagas masivas contra `/pronostico` y `/clasificar`. | 3 | 4 | **12 (Alto)** | *Rate Limiter* por ventana deslizante (`HTTP 429`), caché en memoria `_CACHE_MODELOS` (`p95 = 3.14 ms`) y llave `X-API-Key`. |
| **R5** | **Seguridad** | **Exposición de credenciales AWS o contraseñas POS en GitHub.** | 2 | 5 | **10 (Medio)** | `.gitignore` estricto para `.env*`, escáner automatizado `auditoria_seguridad_e4.py` en CI/CD y almacenamiento exclusivo de hashes `SHA-256`. |
| **R6** | **Operación** | **Corte de internet en la tienda física en hora pico.** | 4 | 4 | **16 (Crítico)** | Aplicaciones nativas **Windows (`.exe`)** y **Android (`.apk`)** 100% *Offline-First* que guardan en disco/IndexedDB y fusionan al reconectar. |
| **R7** | **Datos** | **Inyección de fórmulas maliciosas en lotes CSV (*CSV Injection*).** | 3 | 4 | **12 (Alto)** | Expresión regular en ingesta que bloquea prefijos ejecutables (`=`, `+`, `-`, `@`, `|`) antes de almacenar archivos. |
| **R8** | **Red / BD** | **Acceso externo no autorizado al motor PostgreSQL (`5432`).** | 2 | 5 | **10 (Medio)** | Subred privada `10.20.20.0/24` sin IP pública; Security Group restringido únicamente al SG interno de microservicios. |
| **R9** | **Mensajería** | **Mensajes corruptos ciclando indefinidamente la cola SQS (*Poison Pill*).** | 3 | 3 | **9 (Medio)** | Política de *Redrive* con `maxReceiveCount = 3` hacia la cola de mensajes fallidos `abarrotesiq-ingesta-dlq`. |
| **R10** | **FinOps** | **Cargos inesperados en la factura de AWS por servicios encendidos.** | 2 | 5 | **10 (Medio)** | Arquitectura 100% Free Tier (`S3 + SQS + Lambda + SSM Standard + 1er CloudTrail = $0.00`) y alerta de presupuesto activa en \$0.01 USD. |

---

## 5. Analítica Unidad 3 en E4: Backtesting Walk-Forward, Red GRU, Cadena de Markov y Defensa en Ingesta (100 pts)

Todos los cálculos son reproducibles ejecutando [`services/modelos/validacion_e4.py`](file:///c:/Users/angel/TecNM/Computo%20en%20la%20Nube/pointsale/services/modelos/validacion_e4.py) y consultables vía `GET /validacion-e4`.

### 5.1 Validación Honesta del Pronóstico (*Walk-Forward Backtesting*) vs. Modelo Ingenuo Estacional (35 pts)
* **¿Por qué no se puede revolver (*shuffle*) el orden de una serie de tiempo?** Revolver aleatoriamente días permite entrenar con observaciones de octubre para "predecir" julio (*fuga temporal del futuro*), inflando artificialmente las métricas. Por ello implementamos **validación con ventanas móviles expansivas (*Walk-Forward*)** sobre los **últimos 30 días fuera de muestra**, re-estimando en cada paso $t$ únicamente con datos hasta $t - 1$.

![Backtesting Walk-Forward y Comparativa contra GRU y Naive](img/e4_fig5_backtesting_walkforward.png)

| Modelo Evaluado en Walk-Forward (30 Días Fuera de Muestra) | **MAE** (`MXN`) | **RMSE** (`MXN`) | **MAPE** (`%`) | **$R^2$** | Reducción de RMSE vs. Ingenuo |
| :--- | :---: | :---: | :---: | :---: | :---: |
| **1. Modelo Ingenuo Estacional (`Naive s=7`: $y_{t-7}$)** | `\$392.47` | `\$483.67` | `6.61%` | `-0.1194` | *Línea base de referencia* |
| **2. Red Neuronal Recurrente `GRU` (`BPTT`, 12 unidades)** | `\$340.73` | `\$422.06` | `5.50%` | `+0.1476` | **`-12.7%` (Supera al ingenuo)** |
| **3. `SARIMA(1,0,1)(1,0,0)[7]` + Exógenas** | `\$246.00` | `\$288.74` | `4.06%` | `+0.6011` | **`-40.3%` (Supera al ingenuo)** |
| 🏆 **4. Regresor Lineal Estacional (`OLS` Armónicos + Quincena)** | **`\$240.41`** | **`\$280.24`** | **`3.96%`** | **`+0.6242`** | **`-42.1%` (Campeón en precisión)** |

### 5.2 Modelo Recurrente (`GRU` / Familia `LSTM`) Comparado contra `SARIMA` (25 pts)
* **Fundamentación Teórica:** En una red recurrente simple ($h_t = \tanh(W_h h_{t-1} + W_x x_t)$), al propagar gradientes hacia atrás en el tiempo (*BPTT*), el producto repetido de derivadas menores a 1 provoca el **desvanecimiento del gradiente**, impidiendo recordar ciclos de 7 o 15 días. Las arquitecturas con compuertas (**LSTM** y **GRU**) resuelven esto mediante un carril aditivo de memoria controlada por compuertas sigmoideas de actualización ($z_t$) y reinicio ($r_t$): $h_t = (1 - z_t) \odot h_{t-1} + z_t \odot \tilde{h}_t$.
* **Comparación honesta:** Nuestra red **GRU** (`RMSE = $422.06`) supera claramente al modelo ingenuo estacional (`$483.67`), pero con **92 ventanas de entrenamiento** los modelos estadísticos estructurados (**SARIMA**, `RMSE = $288.74` y **OLS Estacional**, `$280.24`) aprovechan mejor el tamaño muestral sin sobreparametrización.

### 5.3 Máquina de Estados Finitos / Cadena de Markov de Liquidez Operativa (25 pts)
A partir de las **122 jornadas reales** de ventas vs. pagos a proveedores ($r_t = \text{Gasto}_t / \text{Venta}_t$), estimamos la matriz de transición estocástica $P_{ij} = \mathbb{P}(X_{t+1} = j \mid X_t = i)$ sobre **121 transiciones observadas** entre tres estados discretos:
* **`S0: Caja Holgada`** ($r_t < 40\%$): margen amplio en cajón.
* **`S1: Presión Moderada`** ($40\% \le r_t \le 50\%$): vigilancia de cambio.
* **`S2: Alerta de Liquidez`** ($r_t > 50\%$): más de la mitad de la venta diaria se destina a repartidores.

![Matriz de Transición de Markov y Convergencia Estacionaria](img/e4_fig6_cadena_markov.png)

* **Distribución estacionaria $\pi^*$ ($\pi^* P = \pi^*$):** En equilibrio operativo, la tienda pasa **`34.92%`** de los días en *Caja Holgada*, **`37.87%`** en *Presión Moderada* y **`27.20%`** (~2 días por semana) en *Alerta de Liquidez*, lo que fundamenta matemáticamente separar fondo preventivo cada víspera de lunes y quincena.

---

## 6. Cómo Ejecutar y Verificar Todo el Entregable E4 + Proyecto Unidad 3

```powershell
# 1. Ejecutar modelado Unidad 3 + Backtesting Walk-Forward + GRU + Cadena de Markov
py -3.11 services/modelos/validacion_e4.py

# 2. Ejecutar auditoría DevSecOps sobre código, Dockerfiles e IaC
py -3.11 services/auditoria_seguridad_e4.py

# 3. Ejecutar pruebas automatizadas de blindaje (401, 429, 422 Anti-Poisoning, Walk-Forward y Markov)
py -3.11 tests/test_blindaje_e4.py
```

---

## 7. Declaración de Uso de Inteligencia Artificial Generativa (E4)
* **Herramienta utilizada:** Asistente de codificación agente (**Antigravity / Gemini**).
* **Propósito:** Implementación de `services/security_middleware.py`, `infra/terraform/security_e4.tf`, `services/auditoria_seguridad_e4.py`, `services/modelos/validacion_e4.py`, `tests/test_blindaje_e4.py`, cuaderno `notebooks/Proyecto_Integrador_Modelado_Predictivo_U3.ipynb` y reporte ejecutivo PDF.
* **Validación:** Todos los modelos, métricas fuera de muestra, políticas de seguridad y decisiones de negocio fueron revisados y validados por **Adolfo Angel Solis Hernández (`@AngelS0lis`)**.
