const moment = require("moment-timezone");
const { SmartAPI } = require("../../lib");
const { TIMEZONE, API_KEY, SYMBOL_TOKEN } = require("../config");
const dynamicConfig = require('../dynamicConfig');
const eventBus = require('../eventBus');

const fetchNineFortyPrice = async () => {
    const currentTime = moment().tz(TIMEZONE);
    const nineFortyTime = moment.tz(TIMEZONE).set({ hour: 9, minute: 40, second: 0, millisecond: 0 });

    // Only proceed if current time is 9:40 or later
    if (!currentTime.isSameOrAfter(nineFortyTime)) return;

    const startTime = nineFortyTime.clone().subtract(5, "minutes").format("YYYY-MM-DD HH:mm");
    const endTime = nineFortyTime.format("YYYY-MM-DD HH:mm");

    try {
        const smartApi = new SmartAPI({
            api_key: API_KEY,
            access_token: dynamicConfig.JWT_TOKEN,
            refresh_token: dynamicConfig.REFRESH_TOKEN,
        });

        const response = await smartApi.getCandleData({
            exchange: 'NSE',
            symboltoken: SYMBOL_TOKEN,
            interval: "FIVE_MINUTE",
            fromdate: startTime,
            todate: endTime,
        });

        if (!response?.data || !Array.isArray(response.data) || response.success === false) {
            console.log("⚠️ Invalid or no candle data received. Retrying in 10 seconds...", response);
            return retryFetch();
        }

        const latestCandle = response.data[response.data.length - 1];
        const openPrice = parseInt(latestCandle[1], 10);

        eventBus.emit('nineFortyPrice', openPrice);
        console.log("✅ 9:40 Open Price:", openPrice);
    } catch (error) {
        console.log("🚨 Error fetching 9:40 price:", error.stack || error);
        console.log("🔁 Retrying in 10 seconds...");
        return retryFetch();
    }
};

const retryFetch = () => {
    setTimeout(() => {
        fetchNineFortyPrice();
    }, 10000); // 10 seconds
};

module.exports = { fetchNineFortyPrice };
