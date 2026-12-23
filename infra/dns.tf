# Generated from inventory.json: print it with scripts/infra-guard --dns.
# speck.page neither sends nor receives mail (R-0003 Task D). The apex AAAA
# belongs to the Custom Domain and is not managed here (R-0004 decision 8).

resource "cloudflare_dns_record" "dmarc" {
  zone_id = "1f1f3c43f6985ef5408b3439a07d11b3"
  name    = "_dmarc.speck.page"
  type    = "TXT"
  content = "\"v=DMARC1; p=reject\""
  ttl     = 1
  proxied = false

  lifecycle {
    prevent_destroy = true
  }
}

import {
  to = cloudflare_dns_record.dmarc
  id = "1f1f3c43f6985ef5408b3439a07d11b3/a7fbc740c6434044a669783093ea8d3c"
}

resource "cloudflare_dns_record" "domains_wildcard" {
  zone_id = "1f1f3c43f6985ef5408b3439a07d11b3"
  name    = "*.domains.speck.page"
  type    = "CNAME"
  content = "origin.speck.page"
  ttl     = 1
  proxied = true

  lifecycle {
    prevent_destroy = true
  }
}

import {
  to = cloudflare_dns_record.domains_wildcard
  id = "1f1f3c43f6985ef5408b3439a07d11b3/1651e72919fa60fa0e9013c48a86abdd"
}

resource "cloudflare_dns_record" "null_mx" {
  zone_id  = "1f1f3c43f6985ef5408b3439a07d11b3"
  name     = "speck.page"
  type     = "MX"
  content  = "."
  priority = 0
  ttl      = 1
  proxied  = false

  lifecycle {
    prevent_destroy = true
  }
}

import {
  to = cloudflare_dns_record.null_mx
  id = "1f1f3c43f6985ef5408b3439a07d11b3/5ad1fa2e07d011a7ef43b9c51a654bc1"
}

resource "cloudflare_dns_record" "origin" {
  zone_id = "1f1f3c43f6985ef5408b3439a07d11b3"
  name    = "origin.speck.page"
  type    = "AAAA"
  content = "100::"
  ttl     = 1
  proxied = true

  lifecycle {
    prevent_destroy = true
  }
}

import {
  to = cloudflare_dns_record.origin
  id = "1f1f3c43f6985ef5408b3439a07d11b3/57ead1e853f7abc3378eff82e39e9e81"
}

resource "cloudflare_dns_record" "spf" {
  zone_id = "1f1f3c43f6985ef5408b3439a07d11b3"
  name    = "speck.page"
  type    = "TXT"
  content = "\"v=spf1 -all\""
  ttl     = 1
  proxied = false

  lifecycle {
    prevent_destroy = true
  }
}

import {
  to = cloudflare_dns_record.spf
  id = "1f1f3c43f6985ef5408b3439a07d11b3/987bbd4fa38e53b7fc86bee476c800b0"
}
