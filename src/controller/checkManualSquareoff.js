const { SmartAPI } = require("smartapi-javascript");
const Orders = require("../schema/orderModel");
const { API_KEY } = require("../config");
const config = require("../dynamicConfig")
const eventBus = require('../eventBus');

const checkManualSquareOff = async() => {
    try{
        const openOrders = await Orders.find({ orderStatus: "open", indexName:'NIFTY', strategyId: '15_MIN' });
        // console.log('checking manual square off orders', openOrders)
        if(openOrders.length == 1){
            let smart_api = new SmartAPI({
                api_key: API_KEY,
                access_token: config.JWT_TOKEN,
                refresh_token: config.REFRESH_TOKEN,
            });
            let tradeBook = await smart_api.getOrderBook();
            if(tradeBook && tradeBook?.data && tradeBook.data.length > 0){
                let placedOrder = tradeBook.data?.filter(x => x.orderstatus !== "complete")
                if(placedOrder && placedOrder.length == 0){
                    // console.log('openOrders',tradeBook.data[tradeBook.data.length-1])
                    // console.log('placedOrder',placedOrder)
                    const {orderid, uniqueorderid, transactiontype, exchtime, tradingsymbol, averageprice, lotsize, exchange, symboltoken, strikeprice, optiontype, expirydate, orderstatus} =  tradeBook.data[tradeBook.data.length-1]
                    await Orders.findByIdAndUpdate(
                        openOrders[0]._id.toString(),
                        { orderStatus: "complete" },
                        { new: true }
                    );
        
                    const newOrder = new Orders({
                        orderid: orderid,
                        uniqueorderid: uniqueorderid,
                        type: transactiontype,
                        date: exchtime, 
                        instrument: tradingsymbol,
                        price: averageprice,
                        qty: lotsize,
                        exchange, 
                        symboltoken,
                        strikeprice,
                        optiontype,
                        expirydate,
                        orderStatus: orderstatus,
                        description:'',
                        superTrendValue:0,
                        instrumentPrice: 0
                    });
        
                    await newOrder.save();
                    // eventBus.emit('refreshOrders');
                }
                console.log('updated the manual square off order to the DB.')
            }
        }
        
    }catch(e){
        console.log('Error in manual square off', e)
    }
}

module.exports = checkManualSquareOff