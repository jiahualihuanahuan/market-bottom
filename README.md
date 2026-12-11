# Market Bottom

A single-page desk for a US washout rank. A higher number means the market looks more washed out than its own past. It is not a buy or sell signal.

Prices come from Yahoo Finance. CNN Fear & Greed is read from CNN's feed. Social tags come from the public Stocktwits page for SPY. Readings are kept in the local database and refreshed every 5 minutes.

## Run

The live preview in this workspace is `http://127.0.0.1:8080`.

For Docker, from this directory:

```bash
docker compose up --build
```

The published port is `8731` unless `MARKET_BOTTOM_PORT` is set. The database is stored in the `market-data` volume.

## Rank

Each indicator is ranked on its whole downloaded history. Indicators in a category are averaged, then the categories that have history are averaged with equal weight. The marker is how far that result sits from its own average, in standard deviations, out to 3.
