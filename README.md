# Euro Four

Live dashboard for ASML, Roche, HSBC and Shell. Needs Node 22+, no dependencies.

    npm start     # http://127.0.0.1:3000  (PORT and HOST can be set)
    npm test

- Time frames: 1 day, 1 week, 1 month, 3 months, or custom dates. The server rejects anything older than 3 months.
- Prices stream from Yahoo Finance to the server and on to the browser. Polling (15 s open, 60 s closed) backs up the stream.
- Yahoo delays European exchange prices by about 15 minutes and its endpoints are unofficial. For undelayed prices, replace `lib/yahoo.js` with a licensed feed and set `DELAY_MIN` to 0.
- Stocks are defined in `lib/stocks.js`.
