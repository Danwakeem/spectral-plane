# Generated from inventory.json: print it with scripts/infra-guard --workers.
# Existence only: Wrangler owns every setting (R-0004 §3).

resource "cloudflare_worker" "api" {
  account_id = "90528c07259eef641944362705203ac4"
  name       = "spectral-api"

  lifecycle {
    prevent_destroy = true
    ignore_changes  = [subdomain, observability, logpush, tags, tail_consumers, previews_base_config]
  }
}

import {
  to = cloudflare_worker.api
  id = "90528c07259eef641944362705203ac4/f2eda54220aa48578a0be2d9e2aa99de"
}

resource "cloudflare_worker" "view" {
  account_id = "90528c07259eef641944362705203ac4"
  name       = "spectral-view"

  lifecycle {
    prevent_destroy = true
    ignore_changes  = [subdomain, observability, logpush, tags, tail_consumers, previews_base_config]
  }
}

import {
  to = cloudflare_worker.view
  id = "90528c07259eef641944362705203ac4/f5e88f264d8b4041bd70e6d4c1c17e85"
}
