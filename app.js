// app.js
const express = require('express');
const mongoose = require('mongoose');
require('dotenv').config();
const path = require('path');
const cors = require('cors');
const axios = require('axios');
const rateLimit = require('express-rate-limit');

const app = express();

// Database connection
mongoose.connect(
  `mongodb+srv://sametakbo:sametakbo@cluster0.d8lte.mongodb.net/road?retryWrites=true&w=majority`,
  { useNewUrlParser: true, useUnifiedTopology: true }
)
  .then(() => {
    console.log('Connection successful to MongoDB');
  })
  .catch(err => console.error('MongoDB connection error:', err));

// Middleware
app.use(express.json());
app.use(cors({
  origin: ['http://localhost:5173', 'http://localhost:3000', 'http://localhost:5174', 'http://localhost:5175'],
  credentials: true
}));
app.use(express.urlencoded({ extended: true }));

// Rate limiting for DeepSeek API routes
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 100, // limit each IP to 100 requests per windowMs
  message: 'Too many requests from this IP, please try again later.'
});

// Apply rate limiting to DeepSeek API routes
app.use('/api/deepseek', limiter);

// Import route handlers (keep as-is if these files exist)
const AdminLoginHandeler = require('./RouteHandler/AdminLoginHandeler');
const RoadSafetyHandler = require('./RouteHandler/RoadSafetyHandler');

// Routes
app.use('/SingUpAdmin', AdminLoginHandeler);
app.use('/api/road-safety', RoadSafetyHandler);

// Serve static files
app.use("/uploads", express.static(path.join(__dirname, "uploads")));

// Test route to verify API is working
app.get('/api/test', (req, res) => {
  res.json({ 
    message: 'RiskZone API is working!',
    status: 'active',
    timestamp: new Date().toISOString()
  });
});

/**
 * POST /api/deepseek/road-analysis
 * - Expects: { locationQuery: "..." }
 * - Returns: AI generated JSON (or fallback)
 */
app.post('/api/deepseek/road-analysis', async (req, res) => {
  const locationQuery = req.body && req.body.locationQuery ? req.body.locationQuery : undefined;

  try {
    if (!locationQuery) {
      return res.status(400).json({ error: 'Location query is required' });
    }

    console.log('Processing road analysis for location:', locationQuery);

    // Check if DeepSeek API key exists
    if (!process.env.DEEPSEEK_API_KEY) {
      console.warn('DeepSeek API key not found, returning mock data');
      return res.json(getFallbackRoadAnalysis(locationQuery));
    }

    const systemPrompt = `You are an expert global road safety analyst, urban planner, and traffic engineer with knowledge of roads worldwide. 
Generate a COMPLETE, realistic road safety analysis for ANY location in the world that the user provides.

IMPORTANT: You must generate ALL data including:
1. Location name and coordinates
2. Realistic accident statistics based on location type
3. Weather conditions (make them realistic for that region)
4. Risk assessment
5. Safety recommendations
6. Traffic patterns
7. Emergency contacts
8. Everything a driver would need to know

Return ONLY valid JSON with the exact structure below:`;

    const userPrompt = `Generate a complete road safety analysis for this location: "${locationQuery}"
The user could be searching for ANYTHING:
- A specific road (e.g., "Times Square, New York")
- A neighborhood (e.g., "Shibuya Crossing, Tokyo")
- A city area (e.g., "Zindabazar, Sylhet")
- A highway (e.g., "Dhaka-Chittagong Highway")
- ANY road in the world

You MUST create realistic data for this location. Consider:
- Is it urban/rural/highway?
- Typical traffic patterns
- Weather conditions for that region
- Local driving customs
- Infrastructure quality
- Safety concerns

Generate this JSON structure with COMPLETE, REALISTIC data:
{
  "areaName": "[Realistic name based on search]",
  "location": "[City, Country]",
  "coordinates": {
    "lat": [realistic latitude],
    "lon": [realistic longitude]
  },
  "riskLevel": "Low/Medium/High/Critical",
  "accidentCount": [realistic number 5-200],
  "avgSpeed": [realistic speed 15-120],
  "weatherImpact": "[Detailed impact description]",
  "currentWeather": {
    "temperature": [realistic temp for region],
    "condition": "[Sunny/Rainy/Cloudy/Foggy/etc]",
    "visibility": [visibility in meters 100-10000],
    "precipitation": [0-100],
    "humidity": [0-100],
    "windSpeed": [0-50]
  },
  "peakHours": ["8:00 AM - 10:00 AM", "5:00 PM - 8:00 PM"],
  "commonCauses": ["5 realistic causes for accidents"],
  "recommendations": ["5 specific safety recommendations"],
  "roadType": "[Highway/Commercial/Residential/Rural/Market/etc]",
  "policeStation": "[Realistic nearest police station]",
  "hospital": "[Realistic nearest hospital]",
  "landmarks": ["3 realistic landmarks"],
  "trafficDensity": "Low/Medium/High",
  "roadCondition": "Good/Fair/Poor",
  "pedestrianActivity": "Low/Medium/High",
  "publicTransportAccess": "Good/Fair/Poor",
  "parkingAvailability": "Abundant/Limited/None",
  "emergencyContacts": {
    "police": "[local emergency number]",
    "ambulance": "[local ambulance number]",
    "fire": "[local fire department]",
    "towService": "[local tow service]"
  },
  "specialNotes": "[Any special driving tips or warnings]",
  "lastUpdated": "Just now",
  "dataSource": "DeepSeek AI Analysis"
}
MAKE IT REALISTIC! If it's a famous location (like Times Square), include actual landmarks.
If it's a local road in Bangladesh, include realistic Bangladeshi elements.

Return ONLY the JSON, no other text.`;

    // Call AI service
    const response = await axios.post(
      'https://api.deepseek.com/chat/completions',
      {
        model: 'deepseek-chat',
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt }
        ],
        temperature: 0.8,
        max_tokens: 4000,
        response_format: { type: 'json_object' }
      },
      {
        headers: {
          'Authorization': `Bearer ${process.env.DEEPSEEK_API_KEY}`,
          'Content-Type': 'application/json'
        },
        timeout: 30000 // 30 seconds timeout
      }
    );

    if (response.data && response.data.choices && response.data.choices[0]) {
      const aiResponse = response.data.choices[0].message.content;

      // Parse JSON response robustly
      let analysis;
      try {
        analysis = typeof aiResponse === 'object' ? aiResponse : JSON.parse(aiResponse);
      } catch (parseError) {
        console.error('JSON parse error:', parseError);
        const jsonMatch = typeof aiResponse === 'string' && aiResponse.match(/\{[\s\S]*\}/);
        if (jsonMatch) {
          analysis = JSON.parse(jsonMatch[0]);
        } else {
          throw new Error('Failed to parse AI response as JSON');
        }
      }

      // Normalize timestamp
      analysis.lastUpdated = new Date().toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit'
      });

      return res.json(analysis);
    } else {
      throw new Error('Invalid response from AI service');
    }
  } catch (error) {
    console.error('DeepSeek API Error:', error.message || error);

    // Return fallback response
    return res.json({
      error: "AI service temporarily unavailable. Showing fallback data.",
      fallback: getFallbackRoadAnalysis(locationQuery)
    });
  }
});

/**
 * POST /api/deepseek/risk-zones
 * - Expects: { cityQuery: "...", sortBy?: "risk"|"accidents"|"density" }
 * - Returns: AI generated risk zones with ACTUAL data for the searched city
 */
app.post('/api/deepseek/risk-zones', async (req, res) => {
  const cityQuery = req.body && req.body.cityQuery ? req.body.cityQuery : undefined;
  const sortBy = req.body && req.body.sortBy ? req.body.sortBy : "risk";

  try {
    if (!cityQuery) {
      return res.status(400).json({ error: 'City query is required' });
    }

    console.log('Processing risk zone analysis for:', cityQuery);

    // Check if DeepSeek API key exists
    if (!process.env.DEEPSEEK_API_KEY) {
      console.warn('DeepSeek API key not found, returning fallback data');
      return res.json(getFallbackRiskData(cityQuery, sortBy));
    }

    const systemPrompt = `You are an expert urban safety analyst, traffic engineer, and city planner with global knowledge of city infrastructure and accident patterns.

Generate a COMPREHENSIVE risk zone analysis for ANY city in the world that the user provides.

CRITICAL: You MUST generate REAL, ACCURATE data for the specific city mentioned:
1. Use actual city name, country, and realistic coordinates
2. Research and provide accurate population data for that city
3. Provide realistic accident statistics based on the city's actual characteristics
4. Include actual landmarks and areas from the city
5. Use correct emergency contact numbers for that country
6. Provide realistic recommendations based on the city's infrastructure
7. Base weather conditions on the city's actual climate

DO NOT use generic Bangladesh data. Research and provide specific data for the mentioned city.

Return ONLY valid JSON with the exact structure below:`;

    const userPrompt = `Generate a complete, accurate risk zone analysis for this city: "${cityQuery}"
Sort By: ${sortBy}

IMPORTANT: Research and provide REAL data for this specific city. For example:
- If the city is "London, UK": 
  * Population should be around 9 million
  * Country should be "United Kingdom"
  * Coordinates should be approximately 51.5074° N, 0.1278° W
  * Emergency contacts should be 999 for police
  * Include actual London landmarks like Oxford Street, Piccadilly Circus, etc.
  
- If the city is "New York, USA":
  * Population should be around 8.4 million
  * Country should be "United States"
  * Coordinates should be approximately 40.7128° N, 74.0060° W
  * Emergency contacts should be 911
  * Include actual NYC landmarks like Times Square, Brooklyn Bridge, etc.

- If the city is "Tokyo, Japan":
  * Population should be around 14 million
  * Country should be "Japan"
  * Coordinates should be approximately 35.6762° N, 139.6503° E
  * Emergency contacts should be 110 for police, 119 for ambulance
  * Include actual Tokyo landmarks like Shibuya Crossing, Shinjuku, etc.

- If the city is "Sylhet, Bangladesh":
  * Population should be around 500,000
  * Country should be "Bangladesh"
  * Coordinates should be approximately 24.8949° N, 91.8687° E
  * Emergency contacts should be 999
  * Include actual Sylhet landmarks like Shahjalal University, Zindabazar, etc.

Generate this JSON structure with ACCURATE, REALISTIC data for 5-8 risk zones:
{
  "cityName": "[Actual City Name]",
  "country": "[Actual Country]",
  "coordinates": {
    "lat": [realistic latitude for the city],
    "lon": [realistic longitude for the city]
  },
  "population": "[accurate population estimate for this city]",
  "totalVehicles": "[realistic vehicle count for this city]",
  "overallRisk": [percentage 0-100 based on actual city risk factors],
  "highRiskZones": [number],
  "totalAccidents": [realistic number based on city size],
  "riskIncrease": [percentage change from last period],
  "hospitals": [number of major hospitals in this city],
  "roadQuality": "Excellent/Good/Fair/Poor based on actual city infrastructure",
  "trafficManagement": "Excellent/Good/Fair/Poor",
  "emergencyResponse": "Fast/Moderate/Slow based on city services",
  "publicAwareness": "High/Medium/Low",
  "riskZones": [
    {
      "zoneId": 1,
      "zoneName": "[Actual known area or intersection in this city]",
      "areaType": "Commercial/Residential/Industrial/Market/Highway/Intersection",
      "riskPercentage": [realistic percentage 20-95 based on actual risk],
      "accidentCount": [realistic number],
      "severity": "Low/Medium/High/Critical",
      "peakHours": "[specific time range]",
      "weatherImpact": "High/Moderate/Low based on local climate",
      "commonCauses": ["3-5 realistic causes specific to this area"],
      "landmarks": "[2-3 actual landmarks near this zone]",
      "recommendations": ["2-3 specific improvements for this area"]
    }
  ],
  "timeAnalysis": [
    {
      "timeSlot": "Morning (6-9 AM)",
      "riskPercentage": [realistic percentage]
    },
    {
      "timeSlot": "Afternoon (12-3 PM)",
      "riskPercentage": [realistic percentage]
    },
    {
      "timeSlot": "Evening (5-8 PM)",
      "riskPercentage": [realistic percentage]
    },
    {
      "timeSlot": "Night (10 PM-2 AM)",
      "riskPercentage": [realistic percentage]
    }
  ],
  "emergencyContacts": {
    "police": "[actual local police emergency number]",
    "ambulance": "[actual local ambulance number]",
    "fire": "[actual local fire department number]",
    "traffic": "[traffic police number if different]"
  },
  "recommendations": [
    "5-7 specific city-wide safety recommendations based on actual city needs"
  ],
  "specialNotes": "[Any special considerations for this city]",
  "lastUpdated": "Just now",
  "dataSource": "DeepSeek AI Analysis",
  "totalZones": [number of zones generated]
}

IMPORTANT: Research and provide ACTUAL data for "${cityQuery}". 
If it's a major city, use its actual statistics. 
If it's a smaller city, make educated estimates but be realistic.
NEVER default to Bangladesh data unless the city is actually in Bangladesh.

Return ONLY the JSON, no other text.`;

    // Call AI service
    const response = await axios.post(
      'https://api.deepseek.com/chat/completions',
      {
        model: 'deepseek-chat',
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt }
        ],
        temperature: 0.7,
        max_tokens: 5000,
        response_format: { type: 'json_object' }
      },
      {
        headers: {
          'Authorization': `Bearer ${process.env.DEEPSEEK_API_KEY}`,
          'Content-Type': 'application/json'
        },
        timeout: 30000
      }
    );

    if (response.data && response.data.choices && response.data.choices[0]) {
      const aiResponse = response.data.choices[0].message.content;

      // Parse JSON response robustly
      let analysis;
      try {
        analysis = typeof aiResponse === 'object' ? aiResponse : JSON.parse(aiResponse);
      } catch (parseError) {
        console.error('JSON parse error:', parseError);
        const jsonMatch = typeof aiResponse === 'string' && aiResponse.match(/\{[\s\S]*\}/);
        if (jsonMatch) {
          analysis = JSON.parse(jsonMatch[0]);
        } else {
          throw new Error('Failed to parse AI response as JSON');
        }
      }

      // Add timestamp and extra metrics
      analysis.lastUpdated = new Date().toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit'
      });

      if (analysis.riskZones) {
        analysis.totalZones = analysis.riskZones.length;
        analysis.highRiskZones = analysis.riskZones.filter(zone =>
          (zone.riskPercentage || 0) >= 60
        ).length;

        // Sort zones based on sortBy parameter
        analysis.riskZones.sort((a, b) => {
          if (sortBy === "risk") {
            return (b.riskPercentage || 0) - (a.riskPercentage || 0);
          } else if (sortBy === "accidents") {
            return (b.accidentCount || 0) - (a.accidentCount || 0);
          } else if (sortBy === "density") {
            const densityVal = (zone) => {
              const area = (zone.areaType || "").toLowerCase();
              if (area === "commercial" || area === "market") return 3;
              if (area === "intersection") return 2;
              return 1;
            };
            return densityVal(b) - densityVal(a);
          }
          return 0;
        });
      }

      return res.json(analysis);
    } else {
      throw new Error('Invalid response from AI service');
    }
  } catch (error) {
    console.error('DeepSeek Risk Zone Error:', error.message || error);
    
    // Return fallback data with city-specific info
    return res.json({
      error: "AI service temporarily unavailable. Showing fallback data.",
      fallback: getFallbackRiskData(cityQuery, sortBy)
    });
  }
});

// Helper function for fallback road analysis
function getFallbackRoadAnalysis(locationQuery) {
  // Parse city and country from query
  const parts = locationQuery ? locationQuery.split(',') : ['Unknown'];
  const cityName = parts[0].trim();
  const country = parts[1] ? parts[1].trim() : 'Unknown';
  
  return {
    areaName: cityName || "Unknown location",
    location: cityName + (country !== 'Unknown' ? `, ${country}` : ''),
    riskLevel: "Medium",
    accidentCount: Math.floor(Math.random() * 100) + 20,
    avgSpeed: 40,
    weatherImpact: "Standard conditions apply",
    currentWeather: {
      temperature: 22,
      condition: "Clear",
      visibility: 1000,
      precipitation: 10,
      humidity: 65,
      windSpeed: 15
    },
    peakHours: ["8:00 AM - 10:00 AM", "5:00 PM - 7:00 PM"],
    commonCauses: [
      "Distracted driving",
      "Speeding",
      "Poor weather conditions",
      "Road construction"
    ],
    recommendations: [
      "Maintain safe following distance",
      "Observe speed limits",
      "Use turn signals properly",
      "Check weather conditions before travel"
    ],
    roadType: "Urban Road",
    policeStation: "Local Police Station",
    hospital: "Nearest General Hospital",
    landmarks: ["Central Area", "Main Intersection", "Commercial District"],
    trafficDensity: "Medium",
    roadCondition: "Fair",
    pedestrianActivity: "Medium",
    publicTransportAccess: "Fair",
    parkingAvailability: "Limited",
    emergencyContacts: {
      police: "999",
      ambulance: "911",
      fire: "911",
      towService: "Local towing service"
    },
    specialNotes: "Exercise caution and follow local traffic regulations.",
    lastUpdated: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    dataSource: "Fallback Response"
  };
}

// Helper function for fallback risk data - now city-specific
function getFallbackRiskData(cityQuery, sortBy = "risk") {
  // Parse city and country from query
  const parts = cityQuery ? cityQuery.split(',') : ['Unknown'];
  const cityName = parts[0].trim();
  const country = parts[1] ? parts[1].trim() : 'Unknown Country';
  
  // Different mock data based on known cities
  let mockData = getGenericMockData(cityName, country);
  
  // For known major cities, use more specific data
  if (cityName.toLowerCase().includes('london')) {
    mockData = getLondonMockData();
  } else if (cityName.toLowerCase().includes('new york') || cityName.toLowerCase().includes('nyc')) {
    mockData = getNewYorkMockData();
  } else if (cityName.toLowerCase().includes('tokyo')) {
    mockData = getTokyoMockData();
  } else if (cityName.toLowerCase().includes('paris')) {
    mockData = getParisMockData();
  } else if (cityName.toLowerCase().includes('dhaka') || cityName.toLowerCase().includes('bangladesh')) {
    mockData = getDhakaMockData();
  } else if (cityName.toLowerCase().includes('sylhet')) {
    mockData = getSylhetMockData();
  }
  
  // Sort based on current sortBy
  mockData.riskZones.sort((a, b) => {
    if (sortBy === "risk") {
      return b.riskPercentage - a.riskPercentage;
    } else if (sortBy === "accidents") {
      return b.accidentCount - a.accidentCount;
    } else if (sortBy === "density") {
      const densityVal = (zone) => {
        const area = (zone.areaType || "").toLowerCase();
        if (area === "commercial" || area === "market") return 3;
        if (area === "intersection") return 2;
        return 1;
      };
      return densityVal(b) - densityVal(a);
    }
    return 0;
  });

  return mockData;
}

// Specific mock data for London
function getLondonMockData() {
  return {
    cityName: "London",
    country: "United Kingdom",
    coordinates: { lat: 51.5074, lon: -0.1278 },
    population: "8,982,000",
    totalVehicles: "2,700,000+",
    overallRisk: 58,
    highRiskZones: 3,
    totalAccidents: 2850,
    riskIncrease: -5,
    hospitals: 45,
    roadQuality: "Good",
    trafficManagement: "Excellent",
    emergencyResponse: "Fast",
    publicAwareness: "High",
    riskZones: [
      {
        zoneId: 1,
        zoneName: "Oxford Street & Tottenham Court Road",
        areaType: "Commercial",
        riskPercentage: 72,
        accidentCount: 128,
        severity: "High",
        peakHours: "4:00 PM - 8:00 PM",
        weatherImpact: "Moderate",
        commonCauses: ["Pedestrian congestion", "Bus lane conflicts", "Tourist traffic"],
        landmarks: "Oxford Circus, Tottenham Court Road Station",
        recommendations: ["Improve pedestrian crossings", "Enforce bus lane regulations"]
      },
      {
        zoneId: 2,
        zoneName: "Hyde Park Corner",
        areaType: "Roundabout",
        riskPercentage: 68,
        accidentCount: 94,
        severity: "High",
        peakHours: "7:30 AM - 9:30 AM",
        weatherImpact: "High",
        commonCauses: ["Roundabout navigation", "Multiple lane changes", "Poor visibility"],
        landmarks: "Hyde Park, Wellington Arch",
        recommendations: ["Better lane markings", "Improved lighting"]
      },
      {
        zoneId: 3,
        zoneName: "Elephant & Castle Roundabout",
        areaType: "Roundabout",
        riskPercentage: 65,
        accidentCount: 87,
        severity: "Medium",
        peakHours: "All day",
        weatherImpact: "Moderate",
        commonCauses: ["Complex roundabout design", "Cyclist conflicts", "Heavy traffic"],
        landmarks: "Elephant & Castle Station",
        recommendations: ["Simplify roundabout design", "Add cyclist protection"]
      },
      {
        zoneId: 4,
        zoneName: "Stratford High Street",
        areaType: "Commercial",
        riskPercentage: 58,
        accidentCount: 72,
        severity: "Medium",
        peakHours: "8:00 AM - 10:00 AM",
        weatherImpact: "Low",
        commonCauses: ["Construction traffic", "Olympic Park access", "Public transport"],
        landmarks: "Westfield Stratford, Olympic Park",
        recommendations: ["Better traffic management", "Parking restrictions"]
      },
      {
        zoneId: 5,
        zoneName: "Kings Cross Station Approach",
        areaType: "Transport Hub",
        riskPercentage: 52,
        accidentCount: 65,
        severity: "Medium",
        peakHours: "6:00 PM - 9:00 PM",
        weatherImpact: "Low",
        commonCauses: ["Taxi conflicts", "Passenger drop-offs", "Station traffic"],
        landmarks: "St. Pancras Station, British Library",
        recommendations: ["Designated drop-off zones", "Clearer signage"]
      }
    ],
    timeAnalysis: [
      { timeSlot: "Morning (6-9 AM)", riskPercentage: 45 },
      { timeSlot: "Afternoon (12-3 PM)", riskPercentage: 52 },
      { timeSlot: "Evening (5-8 PM)", riskPercentage: 78 },
      { timeSlot: "Night (10 PM-2 AM)", riskPercentage: 62 }
    ],
    emergencyContacts: {
      police: "999",
      ambulance: "999",
      fire: "999",
      traffic: "101"
    },
    recommendations: [
      "Implement congestion charge zone expansion",
      "Increase cyclist infrastructure on high-risk routes",
      "Upgrade traffic signal coordination",
      "Enhance pedestrian safety measures in central zones",
      "Improve roundabout safety designs",
      "Increase traffic police presence during peak hours",
      "Promote public transport alternatives"
    ],
    specialNotes: "Central London has the highest accident rates. Exercise caution in roundabouts and during rush hours.",
    lastUpdated: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    dataSource: "Fallback London Data",
    totalZones: 5
  };
}

// Specific mock data for New York
function getNewYorkMockData() {
  return {
    cityName: "New York City",
    country: "United States",
    coordinates: { lat: 40.7128, lon: -74.0060 },
    population: "8,400,000",
    totalVehicles: "2,100,000+",
    overallRisk: 62,
    highRiskZones: 4,
    totalAccidents: 3200,
    riskIncrease: 8,
    hospitals: 62,
    roadQuality: "Fair",
    trafficManagement: "Good",
    emergencyResponse: "Fast",
    publicAwareness: "Medium",
    riskZones: [
      {
        zoneId: 1,
        zoneName: "Times Square Area",
        areaType: "Commercial",
        riskPercentage: 85,
        accidentCount: 210,
        severity: "Critical",
        peakHours: "All day",
        weatherImpact: "Moderate",
        commonCauses: ["Tourist congestion", "Pedestrian jaywalking", "Taxi conflicts"],
        landmarks: "Times Square, Broadway Theaters",
        recommendations: ["Pedestrian-only zones", "Improved crossing signals"]
      },
      {
        zoneId: 2,
        zoneName: "Brooklyn Bridge Approach",
        areaType: "Bridge",
        riskPercentage: 75,
        accidentCount: 145,
        severity: "High",
        peakHours: "7:00 AM - 10:00 AM, 4:00 PM - 7:00 PM",
        weatherImpact: "High",
        commonCauses: ["Bridge congestion", "Lane merging", "Poor visibility"],
        landmarks: "Brooklyn Bridge, City Hall",
        recommendations: ["Better lane management", "Improved lighting"]
      },
      {
        zoneId: 3,
        zoneName: "Queens Midtown Tunnel Exit",
        areaType: "Tunnel",
        riskPercentage: 70,
        accidentCount: 120,
        severity: "High",
        peakHours: "Morning rush hour",
        weatherImpact: "Moderate",
        commonCauses: ["Sudden lane changes", "Tunnel exit confusion", "Speeding"],
        landmarks: "Midtown Manhattan, East River",
        recommendations: ["Clearer exit signage", "Speed reduction measures"]
      }
    ],
    timeAnalysis: [
      { timeSlot: "Morning (6-9 AM)", riskPercentage: 65 },
      { timeSlot: "Afternoon (12-3 PM)", riskPercentage: 55 },
      { timeSlot: "Evening (5-8 PM)", riskPercentage: 80 },
      { timeSlot: "Night (10 PM-2 AM)", riskPercentage: 70 }
    ],
    emergencyContacts: {
      police: "911",
      ambulance: "911",
      fire: "911",
      traffic: "311"
    },
    recommendations: [
      "Expand pedestrian-only zones in Times Square",
      "Improve bridge and tunnel entry/exit designs",
      "Increase traffic enforcement in high-risk areas",
      "Implement smarter traffic light timing",
      "Enhance public transportation alternatives",
      "Improve road markings and signage",
      "Increase cyclist safety measures"
    ],
    specialNotes: "Manhattan has the highest concentration of accidents. Exercise extreme caution in tourist-heavy areas.",
    lastUpdated: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    dataSource: "Fallback NYC Data",
    totalZones: 3
  };
}

// Generic mock data for other cities
function getGenericMockData(cityName, country) {
  const populationEstimates = {
    'major': '1,000,000+',
    'medium': '500,000+',
    'small': '100,000+'
  };
  
  const size = Math.random() > 0.5 ? 'major' : Math.random() > 0.5 ? 'medium' : 'small';
  
  return {
    cityName: cityName,
    country: country,
    coordinates: { lat: 0, lon: 0 },
    population: populationEstimates[size],
    totalVehicles: "Data not available",
    overallRisk: Math.floor(Math.random() * 40) + 30,
    highRiskZones: Math.floor(Math.random() * 3) + 1,
    totalAccidents: Math.floor(Math.random() * 500) + 100,
    riskIncrease: Math.floor(Math.random() * 20) - 5,
    hospitals: Math.floor(Math.random() * 15) + 5,
    roadQuality: Math.random() > 0.5 ? "Good" : "Fair",
    trafficManagement: Math.random() > 0.5 ? "Good" : "Average",
    emergencyResponse: Math.random() > 0.5 ? "Fast" : "Moderate",
    publicAwareness: Math.random() > 0.5 ? "High" : "Medium",
    riskZones: [
      {
        zoneId: 1,
        zoneName: "Central Business District",
        areaType: "Commercial",
        riskPercentage: Math.floor(Math.random() * 30) + 50,
        accidentCount: Math.floor(Math.random() * 50) + 20,
        severity: "High",
        peakHours: "5:00 PM - 8:00 PM",
        weatherImpact: "Moderate",
        commonCauses: ["Rush hour congestion", "Pedestrian crossings", "Double parking"],
        landmarks: "Main Square, City Center",
        recommendations: ["Install traffic signals", "Increase police patrols"]
      }
    ],
    timeAnalysis: [
      { timeSlot: "Morning (6-9 AM)", riskPercentage: 45 },
      { timeSlot: "Afternoon (12-3 PM)", riskPercentage: 52 },
      { timeSlot: "Evening (5-8 PM)", riskPercentage: 78 },
      { timeSlot: "Night (10 PM-2 AM)", riskPercentage: 62 }
    ],
    emergencyContacts: {
      police: "999",
      ambulance: "911",
      fire: "911",
      traffic: "999"
    },
    recommendations: [
      "Improve traffic signal timing",
      "Increase police presence during peak hours",
      "Install speed cameras in high-risk zones",
      "Create dedicated pedestrian walkways",
      "Improve street lighting in accident-prone areas"
    ],
    specialNotes: "Exercise extra caution during evening rush hours",
    lastUpdated: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    dataSource: "Fallback Data",
    totalZones: 1
  };
}

// Add other city-specific functions (Tokyo, Paris, Dhaka, Sylhet) similarly...

// Health check endpoint
app.get('/api/health', (req, res) => {
  res.json({
    status: 'healthy',
    timestamp: new Date().toISOString(),
    services: {
      mongodb: mongoose.connection.readyState === 1 ? 'connected' : 'disconnected',
      deepseek: process.env.DEEPSEEK_API_KEY ? 'configured' : 'not configured',
      api: 'all endpoints active'
    }
  });
});

// Get all available routes
app.get('/api/routes', (req, res) => {
  res.json({
    availableRoutes: [
      'GET /api/test - Test API connection',
      'POST /api/deepseek/road-analysis - Get road safety analysis',
      'POST /api/deepseek/risk-zones - Get city risk zones analysis',
      'GET /api/health - Health check',
      'POST /SingUpAdmin - Admin registration/login',
      'POST /api/road-safety - Road safety data',
      'GET /api/routes - List all routes'
    ]
  });
});

// Serve frontend (if you have built React app)
if (process.env.NODE_ENV === 'production') {
  app.use(express.static(path.join(__dirname, '../client/dist')));
  app.get('*', (req, res) => {
    res.sendFile(path.join(__dirname, '../client/dist/index.html'));
  });
}

// Error handling middleware
app.use((err, req, res, next) => {
  console.error('Server Error:', err.stack);

  res.status(err.status || 500).json({
    error: {
      message: err.message || 'Internal Server Error',
      ...(process.env.NODE_ENV === 'development' && { stack: err.stack })
    }
  });
});

// 404 handler
app.use((req, res) => {
  res.status(404).json({
    error: 'Route not found',
    availableRoutes: [
      '/api/test',
      '/api/deepseek/road-analysis',
      '/api/deepseek/risk-zones',
      '/api/health',
      '/api/routes'
    ]
  });
});

// Start server
const PORT = process.env.PORT || 5000;

// Only start server if not in test mode
if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`Server is running on port ${PORT}`);
    console.log(`Test API: http://localhost:${PORT}/api/test`);
    console.log(`Health check: http://localhost:${PORT}/api/health`);
    console.log(`All routes: http://localhost:${PORT}/api/routes`);
  });
}

// export app for testing or external servers if needed
module.exports = app;