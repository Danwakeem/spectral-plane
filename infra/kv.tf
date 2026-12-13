# Generated from inventory.json: print it with scripts/infra-guard --kv.
# The OAuth grants and tokens of R-0011 (T-0068). Existence only: nothing binds it yet.

resource "cloudflare_workers_kv_namespace" "oauth" {
  account_id = "90528c07259eef641944362705203ac4"
  title      = "spectral-oauth-prod"

  lifecycle {
    prevent_destroy = true
  }
}

import {
  to = cloudflare_workers_kv_namespace.oauth
  id = "90528c07259eef641944362705203ac4/0ddbd6a0328c41e991045bad17a77343"
}
