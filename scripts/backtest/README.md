# Back-test

Behind `/steam-discount-backtest`. Replays the real engine over April 2019 to August 2020 and compares it with what 187
indie games did. `results.json` is the output the page reads.

1. Download `PriceHistory.zip` from https://data.mendeley.com/datasets/ycy3sy3vj2/1 (CC BY 4.0) and unzip it outside the repo.
2. `pip install numpy scipy`
3. `python3 fetch_steam.py PRICES steam.json`
4. `python3 analyze.py PRICES steam.json games.json`
5. `npx vite-node simulate.ts games.json schedule.json`
6. `BOOT=100 python3 analyze.py PRICES steam.json games.json schedule.json results.json`

Re-running later can shift results slightly: review counts change as players delete reviews.
