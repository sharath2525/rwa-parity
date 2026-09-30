# Captured CMC API evidence

On **30 September 2026 at 16:02:32 UTC**, the configured server key received an HTTP 200 success from `GET /v5/real-world-assets/quotes/latest?rwa_id=1,2&convert=USD`. CMC reported one credit for this response. The excerpt below is a **subset of that actual response**; fields and the second asset were omitted for readability, not invented. It contains no API key.

```json
{
  "status": {"timestamp": "2026-09-30T16:02:31.282Z", "error_code": "0", "credit_count": 1},
  "data": {"rwa_assets": [{
    "rwa_id": 1, "name": "Gold", "symbol": "GOLD",
    "last_updated": "2026-09-30T16:00:33.195Z",
    "tokens": [
      {"crypto_id": 4705, "symbol": "PAXG", "issuer_name": "Paxos", "price": 4164.678034235594},
      {"crypto_id": 5176, "symbol": "XAUt", "issuer_name": "Tether Holdings", "price": 4161.4813069771635},
      {"crypto_id": 34212, "symbol": "XAUM", "issuer_name": "Matrixdock", "price": 4150.9428223648165},
      {"crypto_id": 20245, "symbol": "CGO", "issuer_name": "Comtech Gold", "price": 133.79156482564008}
    ]
  }]}
}
```

The complete captured UTF-8 body was 4,599 bytes. Its SHA-256 was `c13beaec63a1527aed477aa6278b5aec351eff0fca3226eed2016266b9a401a7`. That hash applies to the complete private body, **not** to the abbreviated JSON above. The application retains the response under ignored `data/captures/verified-quotes.json` and saves subsequent real quote responses in ignored `data/parity-v2.json`. A Live passport export includes its own complete raw responses and independently verifiable hashes.

The three included gold units were reviewed against [Paxos](https://www.paxos.com/blog/bringing-paxg-to-solana), [Tether's Gold whitepaper](https://gold.tether.to/Tether%20Gold%20Whitepaper.pdf), and [Matrixdock](https://www.matrixdock.com/xaum). CGO's denominator was not yet verified and is not included in the qualified one-ounce calculation. At any later time, prices and available API credits will differ.

The app also obtained successful live responses from `/v5/real-world-assets/assets/list`, `/v5/real-world-assets/info`, `/v5/real-world-assets/issuers/list`, `/v5/real-world-assets/issuers`, and `/v1/key/info` during local verification. The optional market-pairs route is offered on demand and must be judged by its actual response on the deployed key; this document does not claim it succeeded.
