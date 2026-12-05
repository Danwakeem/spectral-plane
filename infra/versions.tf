# OpenTofu runs only in .github/workflows/infra.yml (FDN-019). scripts/infra-guard
# holds the required content of this file; change both together.
terraform {
  required_version = "1.13.11"

  required_providers {
    cloudflare = {
      source  = "cloudflare/cloudflare"
      version = "~> 5.29"
    }
  }

  # R2 through the S3 API (FDN-020). The bucket (-backend-config), the endpoint
  # (AWS_ENDPOINT_URL_S3) and the keys come from the CI environment.
  backend "s3" {
    key                         = "spectral-plane/infra.tfstate"
    region                      = "auto"
    use_path_style              = true
    use_lockfile                = true
    skip_credentials_validation = true
    skip_metadata_api_check     = true
    skip_region_validation      = true
    skip_requesting_account_id  = true
    skip_s3_checksum            = true
  }

  # The passphrase is merged in from TF_ENCRYPTION, not a variable: variable
  # values are written into plan JSON.
  encryption {
    key_provider "pbkdf2" "state" {}

    method "aes_gcm" "state" {
      keys = key_provider.pbkdf2.state
    }

    state {
      method   = method.aes_gcm.state
      enforced = true
    }

    plan {
      method   = method.aes_gcm.state
      enforced = true
    }
  }
}

# The API token comes from CLOUDFLARE_API_TOKEN.
provider "cloudflare" {}
