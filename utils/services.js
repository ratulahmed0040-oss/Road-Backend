const axios = require('axios');

class WeatherService {
  constructor(apiKey) {
    this.apiKey = apiKey;
    this.baseUrl = 'https://api.openweathermap.org/data/2.5';
  }

  async getCurrentWeather(lat, lon) {
    try {
      const response = await axios.get(`${this.baseUrl}/weather`, {
        params: {
          lat,
          lon,
          appid: this.apiKey,
          units: 'metric'
        }
      });

      const weather = response.data;
      return {
        temperature: Math.round(weather.main.temp),
        condition: this.mapWeatherCondition(weather.weather[0].main),
        visibility: weather.visibility,
        precipitation: weather.rain ? weather.rain['1h'] || 0 : 0,
        windSpeed: weather.wind.speed,
        humidity: weather.main.humidity,
        feelsLike: Math.round(weather.main.feels_like)
      };
    } catch (error) {
      console.error('Weather API Error:', error.message);
      // Return default weather data if API fails
      return this.getDefaultWeather();
    }
  }

  async getCoordinatesFromLocation(location) {
    try {
      const response = await axios.get('http://api.openweathermap.org/geo/1.0/direct', {
        params: {
          q: location,
          limit: 1,
          appid: this.apiKey
        }
      });

      if (response.data.length > 0) {
        return {
          lat: response.data[0].lat,
          lon: response.data[0].lon,
          name: response.data[0].name,
          country: response.data[0].country
        };
      }
      return null;
    } catch (error) {
      console.error('Geocoding Error:', error.message);
      return null;
    }
  }

  mapWeatherCondition(condition) {
    const conditions = {
      'Clear': 'Clear',
      'Clouds': 'Cloudy',
      'Rain': 'Rainy',
      'Drizzle': 'Light Rain',
      'Thunderstorm': 'Thunderstorm',
      'Snow': 'Snowy',
      'Mist': 'Misty',
      'Smoke': 'Smoky',
      'Haze': 'Hazy',
      'Dust': 'Dusty',
      'Fog': 'Foggy',
      'Sand': 'Sandy',
      'Ash': 'Ash',
      'Squall': 'Windy',
      'Tornado': 'Stormy'
    };
    return conditions[condition] || 'Partly Cloudy';
  }

  getDefaultWeather() {
    return {
      temperature: 25,
      condition: 'Partly Cloudy',
      visibility: 1000,
      precipitation: 30,
      windSpeed: 5,
      humidity: 65
    };
  }
}

class DeepSeekService {
  constructor(apiKey) {
    this.apiKey = apiKey;
    this.baseUrl = 'https://api.deepseek.com/v1';
  }

  async generateRoadSafetyAnalysis(location, weatherData, existingData = null) {
    try {
      const prompt = this.createAnalysisPrompt(location, weatherData, existingData);
      
      const response = await axios.post(
        `${this.baseUrl}/chat/completions`,
        {
          model: 'deepseek-chat',
          messages: [
            {
              role: 'system',
              content: 'You are a road safety expert specializing in traffic analysis, accident prevention, and urban planning. Provide detailed, accurate road safety analysis.'
            },
            {
              role: 'user',
              content: prompt
            }
          ],
          temperature: 0.7,
          max_tokens: 2000
        },
        {
          headers: {
            'Authorization': `Bearer ${this.apiKey}`,
            'Content-Type': 'application/json'
          }
        }
      );

      const aiResponse = response.data.choices[0].message.content;
      return this.parseAIResponse(aiResponse);
    } catch (error) {
      console.error('DeepSeek API Error:', error.message);
      return this.getDefaultAnalysis(location);
    }
  }

  createAnalysisPrompt(location, weatherData, existingData) {
    return `
Generate a comprehensive road safety analysis for "${location}" based on current conditions.

WEATHER CONDITIONS:
- Temperature: ${weatherData.temperature}°C
- Condition: ${weatherData.condition}
- Visibility: ${weatherData.visibility} meters
- Precipitation: ${weatherData.precipitation}%
- Wind Speed: ${weatherData.windSpeed} m/s
- Humidity: ${weatherData.humidity}%

${existingData ? `EXISTING DATA (use as reference but update based on current conditions):
${JSON.stringify(existingData, null, 2)}` : ''}

Please provide analysis in this exact JSON format:
{
  "areaName": "${location}",
  "location": "Full location address",
  "riskLevel": "Low/Medium/High/Critical",
  "accidentCount": "Number (0-100)",
  "avgSpeed": "Number in km/h",
  "weatherImpact": "2-3 sentence description",
  "peakHours": ["Array of peak hours"],
  "commonCauses": ["Array of common accident causes"],
  "recommendations": ["Array of safety recommendations"],
  "landmarks": ["Array of important landmarks"],
  "roadType": "Type of road/area",
  "policeStation": "Nearest police station name"
}

Important considerations:
1. Adjust risk level based on weather (rain/fog increases risk)
2. Consider if it's urban/rural/commercial/residential
3. Make accident count realistic for the area type
4. Include specific local landmarks if known
5. Recommendations should be practical and actionable
6. Peak hours should reflect typical traffic patterns
`;
  }

  parseAIResponse(response) {
    try {
      // Extract JSON from the response (handles cases where AI adds extra text)
      const jsonMatch = response.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        return JSON.parse(jsonMatch[0]);
      }
      throw new Error('No JSON found in response');
    } catch (error) {
      console.error('Failed to parse AI response:', error);
      return this.getDefaultAnalysis('Unknown Location');
    }
  }

  getDefaultAnalysis(location) {
    return {
      areaName: location,
      location: `${location}, Unknown Area`,
      riskLevel: "Medium",
      accidentCount: 25,
      avgSpeed: 40,
      weatherImpact: "Moderate traffic conditions",
      peakHours: ["8:00 AM - 10:00 AM", "5:00 PM - 7:00 PM"],
      commonCauses: [
        "Distracted driving",
        "Speeding",
        "Poor road conditions",
        "Weather conditions"
      ],
      recommendations: [
        "Maintain safe following distance",
        "Observe speed limits",
        "Use headlights in poor visibility",
        "Stay alert for pedestrians"
      ],
      landmarks: ["Local market", "Schools", "Residential area"],
      roadType: "Mixed Use",
      policeStation: "Local Police Station"
    };
  }
}

module.exports = { WeatherService, DeepSeekService };