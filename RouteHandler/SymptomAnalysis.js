const mongoose = require('mongoose');

const symptomAnalysisSchema = new mongoose.Schema({
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  userInfo: {
    age: Number,
    gender: String,
    duration: String,
    location: String
  },
  symptoms: [String],
  analysisResults: {
    possibleConditions: [{
      name: String,
      confidence: String,
      severity: String
    }],
    recommendations: [String],
    emergencyWarning: Boolean,
    nearbyHospitals: [{
      name: String,
      address: String,
      phone: String,
      specialties: [String],
      waitingTime: String
    }],
    nearbySpecialists: [{
      name: String,
      specialty: String,
      address: String,
      phone: String
    }]
  },
  analysisDate: {
    type: Date,
    default: Date.now
  },
  createdAt: {
    type: Date,
    default: Date.now,
    expires: '30d' // Auto delete after 30 days for privacy
  }
});

// Add index for faster queries
symptomAnalysisSchema.index({ userId: 1, analysisDate: -1 });
symptomAnalysisSchema.index({ createdAt: 1 });

const SymptomAnalysis = mongoose.model('SymptomAnalysis', symptomAnalysisSchema);

module.exports = SymptomAnalysis;