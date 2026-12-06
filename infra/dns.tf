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
