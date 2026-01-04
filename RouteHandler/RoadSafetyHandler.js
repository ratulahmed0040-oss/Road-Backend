const express = require('express');
const router = express.Router();
const RoadSafety = require('../Scheema/RoadSafety');
const { WeatherService, DeepSeekService } = require('../utils/services');

// Initialize services
const weatherService = new WeatherService(process.env.OPENWEATHER_API_KEY);
const deepSeekService = new DeepSeekService(process.env.DEEPSEEK_API_KEY);

// @route   POST /api/road-safety/analyze
// @desc    Analyze road safety for a location
// @access  Public
router.post('/analyze', async (req, res) => {
  try {
    const { location, lat, lon } = req.body;

    if (!location) {
      return res.status(400).json({ error: 'Location is required' });
    }

    let coordinates;
    
    // Get coordinates if not provided
    if (lat && lon) {
      coordinates = { lat, lon };
    } else {
      const geoData = await weatherService.getCoordinatesFromLocation(location);
      if (!geoData) {
        return res.status(404).json({ error: 'Location not found' });
      }
      coordinates = { lat: geoData.lat, lon: geoData.lon };
    }

    // Get current weather
    const weatherData = await weatherService.getCurrentWeather(
      coordinates.lat,
      coordinates.lon
    );

    // Check if we have existing analysis in database
    let existingAnalysis = await RoadSafety.findOne({
      $or: [
        { areaName: { $regex: new RegExp(location, 'i') } },
        { location: { $regex: new RegExp(location, 'i') } }
      ]
    });

    // Update search count if exists
    if (existingAnalysis) {
      existingAnalysis.searchCount += 1;
      existingAnalysis.lastUpdated = new Date();
      await existingAnalysis.save();
    }

    // Generate new analysis with AI
    const aiAnalysis = await deepSeekService.generateRoadSafetyAnalysis(
      location,
      weatherData,
      existingAnalysis
    );

    // Merge data
    const analysisData = {
      ...aiAnalysis,
      coordinates,
      weatherConditions: {
        ...weatherData,
        lastUpdated: new Date()
      },
      lastUpdated: new Date().toISOString(),
      aiGenerated: true
    };

    // Save to database (update or create)
    if (existingAnalysis) {
      // Update existing
      await RoadSafety.findByIdAndUpdate(existingAnalysis._id, {
        $set: analysisData,
        $inc: { searchCount: 1 }
      });
    } else {
      // Create new
      const newAnalysis = new RoadSafety(analysisData);
      await newAnalysis.save();
    }

    // Format response for frontend
    const formattedResponse = {
      ...analysisData,
      id: existingAnalysis?._id || 'new',
      searchCount: existingAnalysis ? existingAnalysis.searchCount + 1 : 1,
      weatherConditions: {
        temperature: weatherData.temperature,
        condition: weatherData.condition,
        visibility: weatherData.visibility,
        precipitation: weatherData.precipitation,
        windSpeed: weatherData.windSpeed,
        humidity: weatherData.humidity
      }
    };

    res.json({
      success: true,
      data: formattedResponse,
      source: existingAnalysis ? 'database_updated' : 'ai_generated'
    });

  } catch (error) {
    console.error('Road safety analysis error:', error);
    res.status(500).json({
      error: 'Failed to analyze road safety',
      message: error.message
    });
  }
});

// @route   GET /api/road-safety/areas
// @desc    Get all analyzed areas
// @access  Public
router.get('/areas', async (req, res) => {
  try {
    const { limit = 20, page = 1, riskLevel, roadType } = req.query;
    const skip = (page - 1) * limit;

    // Build filter
    const filter = {};
    if (riskLevel) filter.riskLevel = riskLevel;
    if (roadType) filter.roadType = roadType;

    const areas = await RoadSafety.find(filter)
      .sort({ searchCount: -1, lastUpdated: -1 })
      .skip(skip)
      .limit(parseInt(limit))
      .select('-__v -createdAt -updatedAt');

    const total = await RoadSafety.countDocuments(filter);

    res.json({
      success: true,
      data: areas,
      pagination: {
        page: parseInt(page),
        limit: parseInt(limit),
        total,
        pages: Math.ceil(total / limit)
      }
    });
  } catch (error) {
    res.status(500).json({
      error: 'Failed to fetch areas',
      message: error.message
    });
  }
});

// @route   GET /api/road-safety/area/:id
// @desc    Get specific area analysis
// @access  Public
router.get('/area/:id', async (req, res) => {
  try {
    const area = await RoadSafety.findById(req.params.id);
    
    if (!area) {
      return res.status(404).json({ error: 'Area not found' });
    }

    // Update search count
    area.searchCount += 1;
    await area.save();

    res.json({
      success: true,
      data: area
    });
  } catch (error) {
    res.status(500).json({
      error: 'Failed to fetch area',
      message: error.message
    });
  }
});

// @route   GET /api/road-safety/search
// @desc    Search areas by name or location
// @access  Public
router.get('/search', async (req, res) => {
  try {
    const { q } = req.query;

    if (!q) {
      return res.status(400).json({ error: 'Search query is required' });
    }

    const areas = await RoadSafety.find({
      $or: [
        { areaName: { $regex: q, $options: 'i' } },
        { location: { $regex: q, $options: 'i' } },
        { landmarks: { $regex: q, $options: 'i' } }
      ]
    })
    .limit(10)
    .select('areaName location riskLevel accidentCount roadType');

    res.json({
      success: true,
      data: areas
    });
  } catch (error) {
    res.status(500).json({
      error: 'Search failed',
      message: error.message
    });
  }
});

// @route   GET /api/road-safety/stats
// @desc    Get road safety statistics
// @access  Public
router.get('/stats', async (req, res) => {
  try {
    const stats = await RoadSafety.aggregate([
      {
        $group: {
          _id: null,
          totalAreas: { $sum: 1 },
          totalAccidents: { $sum: '$accidentCount' },
          avgAccidents: { $avg: '$accidentCount' },
          highRiskAreas: {
            $sum: { $cond: [{ $in: ['$riskLevel', ['High', 'Critical']] }, 1, 0] }
          },
          byRiskLevel: {
            $push: {
              level: '$riskLevel',
              area: '$areaName',
              accidents: '$accidentCount'
            }
          }
        }
      }
    ]);

    // Get top 5 most searched areas
    const topSearched = await RoadSafety.find()
      .sort({ searchCount: -1 })
      .limit(5)
      .select('areaName searchCount riskLevel');

    res.json({
      success: true,
      data: {
        overall: stats[0] || {},
        topSearched,
        lastUpdated: new Date()
      }
    });
  } catch (error) {
    res.status(500).json({
      error: 'Failed to get statistics',
      message: error.message
    });
  }
});

// @route   PUT /api/road-safety/area/:id
// @desc    Update area analysis (manual override)
// @access  Public (consider adding authentication later)
router.put('/area/:id', async (req, res) => {
  try {
    const { areaName, riskLevel, accidentCount, recommendations } = req.body;

    const updateData = {};
    if (areaName) updateData.areaName = areaName;
    if (riskLevel) updateData.riskLevel = riskLevel;
    if (accidentCount) updateData.accidentCount = accidentCount;
    if (recommendations) updateData.recommendations = recommendations;

    updateData.aiGenerated = false;
    updateData.lastUpdated = new Date();

    const area = await RoadSafety.findByIdAndUpdate(
      req.params.id,
      { $set: updateData },
      { new: true }
    );

    if (!area) {
      return res.status(404).json({ error: 'Area not found' });
    }

    res.json({
      success: true,
      data: area,
      message: 'Area analysis updated successfully'
    });
  } catch (error) {
    res.status(500).json({
      error: 'Failed to update area',
      message: error.message
    });
  }
});

// @route   POST /api/road-safety/bulk
// @desc    Add multiple areas at once (for initial data)
// @access  Public
router.post('/bulk', async (req, res) => {
  try {
    const areas = req.body;

    if (!Array.isArray(areas)) {
      return res.status(400).json({ error: 'Expected an array of areas' });
    }

    const results = await RoadSafety.insertMany(areas);
    
    res.json({
      success: true,
      inserted: results.length,
      data: results
    });
  } catch (error) {
    res.status(500).json({
      error: 'Failed to insert areas',
      message: error.message
    });
  }
});

// @route   DELETE /api/road-safety/area/:id
// @desc    Delete area analysis
// @access  Public
router.delete('/area/:id', async (req, res) => {
  try {
    const area = await RoadSafety.findByIdAndDelete(req.params.id);

    if (!area) {
      return res.status(404).json({ error: 'Area not found' });
    }

    res.json({
      success: true,
      message: 'Area analysis deleted successfully'
    });
  } catch (error) {
    res.status(500).json({
      error: 'Failed to delete area',
      message: error.message
    });
  }
});

// @route   POST /api/road-safety/current-location
// @desc    Analyze road safety for current GPS location
// @access  Public
router.post('/current-location', async (req, res) => {
  try {
    const { lat, lon } = req.body;

    if (!lat || !lon) {
      return res.status(400).json({ error: 'Latitude and longitude are required' });
    }

    // Get weather for coordinates
    const weatherData = await weatherService.getCurrentWeather(lat, lon);

    // Reverse geocode to get location name
    let locationName = 'Current Location';
    try {
      const response = await fetch(
        `https://nominatim.openstreetmap.org/reverse?lat=${lat}&lon=${lon}&format=json`
      );
      const data = await response.json();
      if (data.display_name) {
        locationName = data.display_name.split(',')[0];
      }
    } catch (error) {
      console.error('Reverse geocoding failed:', error);
    }

    // Generate analysis
    const aiAnalysis = await deepSeekService.generateRoadSafetyAnalysis(
      locationName,
      weatherData
    );

    const analysisData = {
      ...aiAnalysis,
      coordinates: { lat, lon },
      weatherConditions: weatherData,
      lastUpdated: new Date().toISOString(),
      aiGenerated: true
    };

    res.json({
      success: true,
      data: analysisData,
      location: locationName
    });

  } catch (error) {
    res.status(500).json({
      error: 'Failed to analyze current location',
      message: error.message
    });
  }
});

module.exports = router;