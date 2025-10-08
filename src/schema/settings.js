const mongoose = require('mongoose');

const settingsSchema = new mongoose.Schema({
  recordId: Number,
  isLiveOrdresAllowed: Boolean,
  jwtToken: String,
  refreshToken: String,
  feedToken: String,
  userId: String,
  isCallDoneForTheDay: Boolean,
  isPutDoneForTheDay: Boolean
});

module.exports = mongoose.model('Settings', settingsSchema);
