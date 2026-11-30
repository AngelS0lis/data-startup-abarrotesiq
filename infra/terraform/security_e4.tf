# =============================================================================
# Blindaje de Infraestructura en Nube (Unidad 4 — Entregable E4)
# Cero Costo Adicional ($0.00 USD FinOps):
# - VPC privada con subredes públicas y privadas aisladas ($0.00 en AWS).
# - Security Groups: SOLO puerto 443 HTTPS expuesto al exterior; SSH cerrado;
#   Base de Datos PostgreSQL en subred privada sin IP pública (solo tráfico interno).
# - Cifrado en tránsito forzado (DenyInsecureTransport TLS) y en reposo en S3.
# - Gestor de secretos sin costo: AWS SSM Parameter Store (Standard SecureString = $0.00).
# - Auditoría activa: AWS CloudTrail para eventos de administración (1er trail = $0.00).
# =============================================================================

variable "pos_api_secret_token" {
  description = "Token de protección de API almacenado cifrado con KMS en SSM Parameter Store ($0.00)"
  type        = string
  default     = "SET_AT_DEPLOY_TIME_NEVER_IN_GIT"
  sensitive   = true
}

# 1. Red Privada Virtual (VPC) con Subredes Aisladas ($0.00 USD)
resource "aws_vpc" "abarrotes_vpc" {
  cidr_block           = "10.20.0.0/16"
  enable_dns_support   = true
  enable_dns_hostnames = true

  tags = {
    Name       = "${var.project_prefix}-vpc-blindada"
    Entregable = "E4-Blindaje"
  }
}

resource "aws_internet_gateway" "igw" {
  vpc_id = aws_vpc.abarrotes_vpc.id
  tags = {
    Name = "${var.project_prefix}-igw"
  }
}

resource "aws_subnet" "subred_publica_https" {
  vpc_id                  = aws_vpc.abarrotes_vpc.id
  cidr_block              = "10.20.1.0/24"
  map_public_ip_on_launch = false

  tags = {
    Name = "${var.project_prefix}-subnet-borde-443"
  }
}

resource "aws_subnet" "subred_privada_app" {
  vpc_id                  = aws_vpc.abarrotes_vpc.id
  cidr_block              = "10.20.10.0/24"
  map_public_ip_on_launch = false

  tags = {
    Name = "${var.project_prefix}-subnet-privada-microservicios"
  }
}

resource "aws_subnet" "subred_privada_bd" {
  vpc_id                  = aws_vpc.abarrotes_vpc.id
  cidr_block              = "10.20.20.0/24"
  map_public_ip_on_launch = false

  tags = {
    Name = "${var.project_prefix}-subnet-privada-bd-sin-ip-publica"
  }
}

# 2. Cortafuegos (Security Groups): SOLO Puerto 443 Abierto a Internet; SSH Cerrado; BD Privada
resource "aws_security_group" "borde_https_443" {
  name        = "${var.project_prefix}-sg-solo-https-443"
  description = "Unicamente permite trafico HTTPS TLS en puerto 443. Puerto 22 SSH cerrado."
  vpc_id      = aws_vpc.abarrotes_vpc.id

  ingress {
    description = "Unico puerto expuesto: HTTPS TLS 443"
    from_port   = 443
    to_port     = 443
    protocol    = "tcp"
    cidr_blocks = ["0.0.0.0/0"]
  }

  egress {
    description = "Salida HTTPS hacia servicios AWS (S3, SQS, KMS)"
    from_port   = 443
    to_port     = 443
    protocol    = "tcp"
    cidr_blocks = ["0.0.0.0/0"]
  }
}

resource "aws_security_group" "microservicios_internos" {
  name        = "${var.project_prefix}-sg-microservicios-privados"
  description = "Recibe trafico solo desde el balanceador HTTPS de borde"
  vpc_id      = aws_vpc.abarrotes_vpc.id

  ingress {
    description     = "Ingesta FastAPI desde borde 443"
    from_port       = 8000
    to_port         = 8001
    protocol        = "tcp"
    security_groups = [aws_security_group.borde_https_443.id]
  }

  egress {
    from_port   = 0
    to_port     = 0
    protocol    = "-1"
    cidr_blocks = ["0.0.0.0/0"]
  }
}

resource "aws_security_group" "bd_postgresql_privada" {
  name        = "${var.project_prefix}-sg-postgresql-aislada"
  description = "Base de datos sin IP publica; solo acepta conexiones internas de microservicios"
  vpc_id      = aws_vpc.abarrotes_vpc.id

  ingress {
    description     = "PostgreSQL 5432 exclusivamente desde microservicios internos"
    from_port       = 5432
    to_port         = 5432
    protocol        = "tcp"
    security_groups = [aws_security_group.microservicios_internos.id]
  }
}

# 3. Cifrado en Tránsito Obligatorio (TLS) sobre el Data Lake S3
resource "aws_s3_bucket_policy" "datalake_forzar_https" {
  bucket = aws_s3_bucket.datalake.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid       = "RechazarTransporteSinCifrarTLS"
        Effect    = "Deny"
        Principal = "*"
        Action    = "s3:*"
        Resource = [
          aws_s3_bucket.datalake.arn,
          "${aws_s3_bucket.datalake.arn}/*"
        ]
        Condition = {
          Bool = {
            "aws:SecureTransport" = "false"
          }
        }
      }
    ]
  })
}

# 4. Gestor de Secretos Cifrado con AWS KMS en Capa Gratuita ($0.00 USD: SSM SecureString)
resource "aws_ssm_parameter" "api_token_secreto" {
  name        = "/${var.project_prefix}/prod/api_key"
  description = "Llave de autenticacion del API cifrada en reposo con llave administrada AWS KMS (aws/ssm)"
  type        = "SecureString"
  tier        = "Standard" # 100% Gratuito ($0.00 USD/mes)
  value       = var.pos_api_secret_token
}

# 5. Bitácora de Auditoría CloudTrail (1er Trail de Eventos de Administración = $0.00 USD)
data "aws_caller_identity" "actual" {}

resource "aws_s3_bucket" "auditoria_logs" {
  bucket        = "${var.s3_bucket_name}-audit-logs"
  force_destroy = true
}

resource "aws_s3_bucket_public_access_block" "auditoria_logs_privado" {
  bucket                  = aws_s3_bucket.auditoria_logs.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_server_side_encryption_configuration" "auditoria_logs_cifrado" {
  bucket = aws_s3_bucket.auditoria_logs.id
  rule {
    apply_server_side_encryption_by_default {
      sse_algorithm = "AES256"
    }
  }
}

resource "aws_s3_bucket_policy" "cloudtrail_escritura" {
  bucket = aws_s3_bucket.auditoria_logs.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid       = "AWSCloudTrailAclCheck"
        Effect    = "Allow"
        Principal = { Service = "cloudtrail.amazonaws.com" }
        Action    = "s3:GetBucketAcl"
        Resource  = aws_s3_bucket.auditoria_logs.arn
      },
      {
        Sid       = "AWSCloudTrailWrite"
        Effect    = "Allow"
        Principal = { Service = "cloudtrail.amazonaws.com" }
        Action    = "s3:PutObject"
        Resource  = "${aws_s3_bucket.auditoria_logs.arn}/AWSLogs/${data.aws_caller_identity.actual.account_id}/*"
        Condition = {
          StringEquals = { "s3:x-amz-acl" = "bucket-owner-full-control" }
        }
      }
    ]
  })
}

resource "aws_cloudtrail" "bitacora_principal" {
  name                          = "${var.project_prefix}-cloudtrail-auditoria"
  s3_bucket_name                = aws_s3_bucket.auditoria_logs.id
  include_global_service_events = true
  is_multi_region_trail         = false
  enable_log_file_validation    = true
  depends_on                    = [aws_s3_bucket_policy.cloudtrail_escritura]
}
