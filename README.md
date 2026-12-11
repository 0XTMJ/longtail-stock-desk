# Long-Tail Stock Desk

Where do you get filled on tokenized stocks on Solana, are the prices consistent, does liquidity provision pay, and where does it make sense to LP: across ~750 tokenized names, from NVDA to the long tail.

Built for the CoinGecko API x Superteam **Long Tail** hackathon on Solana (1-15 Dec 2026).

> Status: data collection is running; the app is under construction. Sections marked TODO are filled in before submission.

## What it does

TODO

## How CoinGecko API is used

TODO: list of endpoints and what each drives (see `common/coingecko.py`).

## How Solana is used

TODO

## Run it locally

```bash
cp .env.example .env    # set POSTGRES_PASSWORD; add your CoinGecko key if you have one
docker compose up -d --build
docker compose logs -f collector
```

Without Docker: Python 3.12, `pip install -r requirements.txt`, set `DATABASE_URL`, then `python -m collector.main`.
`python -m collector.main --dry-run` hits each source once without a database.

## Repository layout

- `common/`: shared utilities (CoinGecko client, HTTP with rate limits, Jupiter token metadata, Postgres helpers).
  The same folder is used by our other Long Tail entry; each repo runs on its own.
- `collector/`: periodic data collection into Postgres.
- `migrations/`: SQL schema.

## What's new since 1 Dec

Everything in this repository was written during the hackathon.

## Data attribution

Market data provided by [CoinGecko](https://www.coingecko.com/en/api).
