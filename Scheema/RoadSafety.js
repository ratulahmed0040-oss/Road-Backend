const mongoose = require('mongoose');

const roadSafetySchema = new mongoose.Schema({
  areaName: {
    type: String,
    required: true,
    trim: true
  },
  location: {
    type: String,
    required: true
  },
  coordinates: {
    lat: Number,
    lon: Number
  },
  riskLevel: {
    type: String,
    enum: ['Low', 'Medium', 'High', 'Critical'],
    default: 'Medium'
  },
  accidentCount: Number,
  avgSpeed: Number,
  weatherImpact: String,
  peakHours: [String],
  commonCauses: [String],
  recommendations: [String],
  weatherConditions: {
    temperature: Number,
    condition: String,
    visibility: Number,
    precipitation: Number,
    windSpeed: Number,
    humidity: Number
  },
  landmarks: [String],
  roadType: {
    type: String,
    enum: [
      'Commercial Zone',
      'Market Area',
      'Residential/Educational',
      'Mixed Commercial/Residential',
      'Highway',
      'Commercial/Shopping',
      'Wholesale Market',
      'Industrial',
      'Rural',
      'Urban'
    ]
  },
  policeStation: String,
  lastUpdated: {
    type: Date,
    default: Date.now
  },
  searchCount: {
    type: Number,
    default: 0
  },
  aiGenerated: {
    type: Boolean,
    default: true
  }
}, {
  timestamps: true
});

// Index for faster searching
roadSafetySchema.index({ areaName: 'text', location: 'text', landmarks: 'text' });
roadSafetySchema.index({ coordinates: '2dsphere' });

module.exports = mongoose.model('RoadSafety', roadSafetySchema);