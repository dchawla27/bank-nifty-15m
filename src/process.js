const { fetchCandleData } = require("./controller/candleData");
const { startWebSocket, stopWebSocket } = require("./controller/webSocket");
const {  INTERVAL_MS } = require("./config");

const fetchLoginDetails = require("./controller/fetchLoginDetails");

const OrderPlacer = require('./controller/placeOrder');

let interval = null;

const startProcess = async () => {
    if (interval) return;
    // await connectDB();
    await fetchLoginDetails();

    fetchCandleData();
    startWebSocket();
    interval = setInterval(fetchCandleData, INTERVAL_MS);
    
};

const stopProcess = async() => {
    clearInterval(interval);
    interval = null;
    await OrderPlacer.dayCloseCheck()
    // await OrderPlacer.disAllowLiveOrder()
    stopWebSocket();
};

module.exports = { startProcess, stopProcess };
