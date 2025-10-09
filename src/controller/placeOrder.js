const { TIMEZONE, MARKET_END_HOURS, MARKET_END_MINUTES, API_KEY, GAP_POINTS, PROFIT_POINTS, STOP_LOSS_POINTS } = require('../config');
const eventBus = require('../eventBus');
const momentTz = require("moment-timezone");
const Orders = require("../schema/orderModel")
const config = require('../dynamicConfig')
const {searchScrip} = require("./searchScript");
const { placeFirstOrderToAngel, placeSqareOffOrderToAngel } = require('./placeOrderToAngel');
const { OT, INDEXES, STRATEGYID } = require('../common/constants');
const algotrend = require('../schema/algotrend');
const Settings = require("../schema/settings")

class OrderPlacer {
    constructor() {
        this.ltp = null;
        this.superTrendValue = null;
        this.superTrendDirection = null;
        this.isOrderPlaced = null;
        this.targetPrice = null
        this.orderQty = 75
        this.isOrderProcessStarted = false;

        this.checkOpenOrders()

        eventBus.on('ltp', async(data) => {
            this.ltp = parseInt(data);
            if(!this.isOrderProcessStarted) this.checkConditions();
        });

        eventBus.on('superTrendValue', async (data) => {
            this.superTrendValue = parseInt(data);
            // console.log('Updated SuperTrend Value:', this.superTrendValue);
            // console.log(this.ltp, this.superTrendDirection, this.superTrendValue)
            if(this.ltp && this.superTrendValue && this.superTrendDirection){
                let superTrendDetails = new algotrend({ superTrendValue: this.superTrendValue, ltp: this.ltp, superTrendDirection: this.superTrendDirection, superTrendIndexName: INDEXES.BANK_NIFTY, superTrendStrategyId: STRATEGYID.BANK_NIFTY_15M})
                await superTrendDetails.save();
            }
            
            if(!this.isOrderProcessStarted) this.checkConditions();
        });

        eventBus.on('superTrendDirection', (data) => {
            this.superTrendDirection = data;
            // console.log('Updated SuperTrend Direction:', this.superTrendDirection);
            if(!this.isOrderProcessStarted) this.checkConditions();
        });

        // eventBus.on('refreshOrders', () => {
        //     this.checkOpenOrders();
        // });
    }


    async checkOpenOrders(){
        try{
            const openOrders = await Orders.find({ orderStatus: "open", indexName: INDEXES.BANK_NIFTY, strategyId: STRATEGYID.BANK_NIFTY_15M });
            if (openOrders.length > 0) {
               this.isOrderPlaced = openOrders[0]
            }
            // console.log('openOrders',openOrders)
        }catch(e){
            console.log('error in fetching open orders:',e)
        }
    }

    async checkConditions() {
        if(this.isOrderProcessStarted) return false;
        this.isOrderProcessStarted = true;
        try {
            if (this.ltp !== null && this.superTrendValue !== null && this.superTrendDirection !== null) {
                this.targetPrice = null
                // console.log( this.superTrendDirection, this.superTrendValue)
                let orderType = this.superTrendDirection === "up" ? OT.BUY : OT.SELL;
                let description = '';
                if (this.isOrderPlaced) {
                    
                    const { type, optiontype, instrumentPrice } = this.isOrderPlaced;
                    orderType = type === OT.SELL ? OT.BUY : OT.SELL;
                   
                    if(optiontype == "CE"){
                        const diff = instrumentPrice - this.ltp ;
                        if(this.ltp > instrumentPrice && this.superTrendDirection === "down"){ // profit exit
                            this.targetPrice = this.ltp;
                            description = "TREND_DIRECTION_CHANGE";
                        }else if(this.ltp > instrumentPrice && this.ltp - instrumentPrice >= PROFIT_POINTS){
                            this.targetPrice = this.ltp;
                            description = "TargetAchived";
                        }else if(diff >= STOP_LOSS_POINTS){
                            this.targetPrice = this.ltp;
                            description = "STOP_LOSS_HIT";
                        }
                    }else if(optiontype == "PE"){
                        const diff = this.ltp - instrumentPrice ;
                        if(instrumentPrice > this.ltp && this.superTrendDirection === "up"){ // profit exit
                            this.targetPrice = this.ltp;
                            description = "TREND_DIRECTION_CHANGE";
                        }else if(instrumentPrice > this.ltp && instrumentPrice - this.ltp >= PROFIT_POINTS){
                            this.targetPrice = this.ltp;
                            description = "TargetAchived";
                        }else if(diff >= STOP_LOSS_POINTS){
                            this.targetPrice = this.ltp;
                            description = "STOP_LOSS_HIT";
                        }
                    } 
                } else {
                    this.targetPrice = this.superTrendDirection === "up" ? this.superTrendValue + GAP_POINTS : this.superTrendValue - GAP_POINTS;
                    // this.targetPrice = this.ltp;
                }
        
                
                if (this.targetPrice !== null && this.ltp === this.targetPrice) {
                    try {
                        await this.initiateOrder(this.ltp, this.superTrendDirection, description, this.superTrendValue);
                        // console.log('order place complete', this.isOrderProcessStarted)
                    } catch (error) {
                        console.log(error)
                    }
                }
            }
        }catch(e){
            console.log("Error in checkConditions:", e);
        }finally {
            this.targetPrice = null
            this.isOrderProcessStarted = false; // Ensure reset after execution
        }

    }

    async isLiveOrderAllowed() {
        try{
            const settings = await Settings.find();
            if(settings && settings.length == 1){
                return settings[0].isLiveOrdresAllowed
            }
            return false;    
        }catch(e){
            console.log('error::', e)
            return false
        }
    }

    async initiateOrder(ltp, superTrendDirection, description, superTrendValue) {

        const allowed = await this.isLiveOrderAllowed();
        if(!allowed) return false;
        console.log("Initiating order with:", ltp, superTrendDirection, superTrendValue);
    
        // const session = await Orders.startSession();
        // session.startTransaction(); // Start transaction
    
        try {
            const openOrders = await Orders.find({ orderStatus: "open", indexName: INDEXES.BANK_NIFTY, strategyId: STRATEGYID.BANK_NIFTY_15M });
            
            if (openOrders.length > 0) {
                console.log("Placing square off order to Angel");
                let res = await placeSqareOffOrderToAngel(openOrders);
                if (!res) return false
    
                await Orders.findByIdAndUpdate(
                    openOrders[0]._id.toString(),
                    { orderStatus: "complete" },
                    { new: true }
                );
    
                const newOrder = new Orders({
                    ...res,
                    orderStatus: "complete",
                    superTrendValue: this.superTrendValue,
                    description,
                    instrumentPrice: ltp,
                    indexName: INDEXES.BANK_NIFTY, 
                    strategyId: STRATEGYID.BANK_NIFTY_15M
                });
    
                await newOrder.save();
    
                this.isOrderPlaced = null;
                if(description == "TargetAchived"){
                    await this.disAllowLiveOrder()
                }

                return true
            } else {
                // let extraCheckPassed = superTrendDirection == 'up' ? ltp -  superTrendValue <= GAP_POINTS : superTrendValue - ltp <= GAP_POINTS
                let extraCheckPassed = 1 // to be changed
                if(extraCheckPassed){
                    console.log("Placing first order to Angel");
                    let res = await placeFirstOrderToAngel(ltp, superTrendDirection);
                    if (!res) return false
        
                    const newOrder = new Orders({
                        ...res,
                        orderStatus: "open",
                        superTrendValue: superTrendValue,
                        indexName: INDEXES.BANK_NIFTY, 
                        strategyId: STRATEGYID.BANK_NIFTY_15M
                    });
        
                    await newOrder.save();
                    this.isOrderPlaced = newOrder;
                }
            }
    
            // await session.commitTransaction(); // Commit transaction
            return true;
        } catch (error) {
            console.log("Error in initiateOrder:", error);
            // await session.abortTransaction(); // Rollback transaction on error
            return false;
        } 
    }    

    async dayCloseCheck(){
        console.log('checking day close');
        if(this.isOrderPlaced == null){
            await this.allowLiveOrder();
            return
        }else{
             this.isOrderProcessStarted = true;
            try{
                await this.initiateOrder(this.ltp, this.superTrendDirection, "DAY_TIME_END", this.superTrendValue);
            }catch(e){
                console.log('error at DAY_TIME_END square off',e)
            }finally{
                this.isOrderProcessStarted = false;
                await this.allowLiveOrder();
            }
        } 

       
    }

    async disAllowLiveOrder(){
        try{
            await Settings.findByIdAndUpdate(
                "67af382c21b51ebda83c5748",
                { isLiveOrdresAllowed: false},
                { new: true }
            );
            console.log('Disabled the live orders on profit')
        }catch(e){
            console.log('error in disabling the live orders', e)
        }
        
   }

    async allowLiveOrder(){
        try{
            await Settings.findByIdAndUpdate(
                "67af382c21b51ebda83c5748",
                { isLiveOrdresAllowed: true },
                { new: true }
            );
            console.log('enabled the live orders')
        }catch(e){
            console.log('error in enabling the live orders')
        }
    }
    
}

module.exports = new OrderPlacer();
