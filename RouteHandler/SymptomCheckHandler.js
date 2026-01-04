const express = require('express');
const router = express.Router();
const fetch = require('node-fetch');

// POST /analyze-symptoms - Analyze symptoms without file upload
router.post('/analyze-symptoms', async (req, res) => {
  try {
    const { symptoms, userInfo } = req.body;

    console.log('Received symptom analysis request:', {
      symptomsCount: symptoms?.length || 0,
      userInfo: userInfo
    });

    // Validate required fields
    if (!symptoms || !Array.isArray(symptoms) || symptoms.length === 0) {
      return res.status(400).json({
        success: false,
        error: 'Please provide at least one symptom'
      });
    }

    if (!userInfo || !userInfo.age || !userInfo.gender || !userInfo.duration) {
      return res.status(400).json({
        success: false,
        error: 'Please provide all required user information (age, gender, duration)'
      });
    }

    // Get analysis from AI
    const analysisResult = await analyzeSymptomsWithAI(symptoms, userInfo);

    res.json({
      success: true,
      results: analysisResult
    });

  } catch (error) {
    console.error('Symptom analysis error:', error);
    
    res.status(500).json({
      success: false,
      error: 'Symptom analysis failed',
      details: error.message
    });
  }
});

// AI Analysis Function for symptoms only
async function analyzeSymptomsWithAI(symptoms, userInfo) {
  try {
    const DEEPSEEK_API_KEY = process.env.DEEPSEEK_API_KEY;

    const prompt = `
      Medical Symptom Analysis - AI Diagnostic Assistant

      PATIENT INFORMATION:
      - Age: ${userInfo.age || 'Not specified'}
      - Gender: ${userInfo.gender || 'Not specified'}
      - Symptom Duration: ${userInfo.duration || 'Not specified'}
      - Location: ${userInfo.location || 'Not specified'}

      REPORTED SYMPTOMS: ${symptoms.join(', ')}

      INSTRUCTIONS:
      Analyze these symptoms comprehensively and provide:
      
      1. POSSIBLE CONDITIONS: List possible medical conditions based on the symptoms.
      2. SEVERITY ASSESSMENT: Assess the severity of each condition.
      3. RECOMMENDATIONS: Provide specific medical recommendations.
      4. EMERGENCY WARNING: If urgent medical attention is needed.
      5. HEALTHCARE ADVICE: Suggest appropriate next steps.

      FORMAT YOUR RESPONSE AS:
      POSSIBLE_CONDITIONS:
      1. [Condition Name] | [Confidence Level: High/Medium/Low] | [Severity: Low/Medium/High/Emergency]
      2. [Condition Name] | [Confidence Level] | [Severity]

      RECOMMENDATIONS:
      1. [Recommendation 1]
      2. [Recommendation 2]

      EMERGENCY_WARNING: [true/false]
    `;

    const response = await fetch(
      'https://api.deepseek.com/v1/chat/completions',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${DEEPSEEK_API_KEY}`
        },
        body: JSON.stringify({
          model: 'deepseek-chat',
          messages: [
            {
              role: 'system',
              content: `You are an expert medical AI assistant. Provide accurate, professional medical analysis based on reported symptoms. Always base your analysis on standard medical guidelines and practices.`
            },
            {
              role: 'user',
              content: prompt
            }
          ],
          max_tokens: 2000,
          temperature: 0.7
        })
      }
    );

    if (!response.ok) {
      throw new Error('AI Analysis API call failed');
    }

    const data = await response.json();
    const aiResponse = data.choices[0].message.content;
    
    // Parse the AI response
    const parsedResults = parseSymptomAnalysisResponse(aiResponse);
    
    // Get healthcare information
    const healthcareInfo = await getHealthcareInformation(
      userInfo.location,
      parsedResults.possibleConditions || []
    );

    return {
      ...parsedResults,
      ...healthcareInfo,
      analysisDate: new Date().toLocaleDateString(),
      analysisTime: new Date().toLocaleTimeString(),
      source: 'Symptom Analysis',
      hasMedicalReport: false
    };

  } catch (error) {
    console.error('AI Analysis Error:', error);
    return getDefaultSymptomAnalysis();
  }
}

// Parse AI response for symptom analysis
function parseSymptomAnalysisResponse(aiText) {
  try {
    const results = {
      possibleConditions: [],
      recommendations: [],
      emergencyWarning: false
    };

    // Extract Possible Conditions
    const conditionsMatch = aiText.match(/POSSIBLE_CONDITIONS:([\s\S]*?)(RECOMMENDATIONS:|EMERGENCY_WARNING:|$)/i);
    if (conditionsMatch) {
      results.possibleConditions = conditionsMatch[1]
        .split('\n')
        .filter(line => line.trim() && line.includes('|'))
        .map(line => {
          const parts = line.split('|').map(part => part.trim());
          return {
            name: parts[0]?.replace(/^\d+\.\s*/, '') || 'Medical Condition',
            confidence: parts[1] || 'Needs evaluation',
            severity: parts[2] || 'Unknown'
          };
        })
        .slice(0, 5);
    }

    // Extract Recommendations
    const recommendationsMatch = aiText.match(/RECOMMENDATIONS:([\s\S]*?)(EMERGENCY_WARNING:|$)/i);
    if (recommendationsMatch) {
      results.recommendations = recommendationsMatch[1]
        .split('\n')
        .filter(line => line.trim() && line.length > 10)
        .map(line => line.replace(/^\d+\.\s*/, '').trim())
        .slice(0, 5);
    }

    // Extract Emergency Warning
    const emergencyMatch = aiText.match(/EMERGENCY_WARNING:\s*(true|false)/i);
    results.emergencyWarning = emergencyMatch
      ? emergencyMatch[1].toLowerCase() === 'true'
      : aiText.toLowerCase().includes('emergency') ||
        aiText.toLowerCase().includes('immediately') ||
        aiText.toLowerCase().includes('urgent');

    // Fallback values
    if (results.possibleConditions.length === 0) {
      results.possibleConditions = [
        {
          name: 'Professional Medical Evaluation Required',
          confidence: 'Requires assessment',
          severity: 'Consult Doctor'
        }
      ];
    }

    if (results.recommendations.length === 0) {
      results.recommendations = [
        'Consult a healthcare professional for proper diagnosis',
        'Monitor your symptoms and seek medical attention if they worsen',
        'Rest and stay hydrated'
      ];
    }

    return results;

  } catch (error) {
    console.error('Parse Error:', error);
    return getDefaultSymptomAnalysis();
  }
}

function getDefaultSymptomAnalysis() {
  return {
    possibleConditions: [
      {
        name: 'Consult Healthcare Provider',
        confidence: 'Requires professional assessment',
        severity: 'Unknown'
      }
    ],
    recommendations: [
      'Schedule an appointment with a healthcare provider',
      'Monitor your symptoms closely',
      'Seek emergency care if symptoms worsen'
    ],
    emergencyWarning: false
  };
}

// Get healthcare information
async function getHealthcareInformation(location, conditions) {
  try {
    if (!location) {
      return getDefaultHealthcareInfo();
    }

    const DEEPSEEK_API_KEY = process.env.DEEPSEEK_API_KEY;

    const healthcarePrompt = `
      Based on the patient's location: ${location}
      And possible medical conditions: ${conditions.map((c) => c.name).join(', ')}
      
      Provide information about healthcare facilities in ${location}.
      Include hospitals, clinics, and specialists that could help with these conditions.
    `;

    const response = await fetch(
      'https://api.deepseek.com/v1/chat/completions',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${DEEPSEEK_API_KEY}`
        },
        body: JSON.stringify({
          model: 'deepseek-chat',
          messages: [
            {
              role: 'system',
              content: 'You are a healthcare information specialist. Provide realistic healthcare facility information.'
            },
            {
              role: 'user',
              content: healthcarePrompt
            }
          ],
          max_tokens: 1000,
          temperature: 0.7
        })
      }
    );

    if (!response.ok) throw new Error('Healthcare info API error');

    const data = await response.json();
    return parseHealthcareResponse(data.choices[0].message.content, location);
    
  } catch (error) {
    console.error('Healthcare info error:', error);
    return getDefaultHealthcareInfo();
  }
}

function parseHealthcareResponse(aiText, location) {
  const hospitals = [];
  const lines = aiText.split('\n');

  lines.forEach((line) => {
    if (line.includes('Hospital') || line.includes('Medical Center') || line.includes('Clinic')) {
      const name = line.replace(/^\d+\.\s*/, '').trim();
      if (name && name.length > 5) {
        hospitals.push({
          name: name,
          address: `${location} - Address available online`,
          phone: 'Contact local directory',
          specialties: ['General Healthcare', 'Emergency Care'],
          waitingTime: 'Varies'
        });
      }
    }
  });

  return {
    nearbyHospitals: hospitals.length > 0 ? hospitals.slice(0, 3) : getDefaultHospitals(location)
  };
}

function getDefaultHospitals(location) {
  return [
    {
      name: `General Hospital in ${location || 'your area'}`,
      address: 'Please search for hospitals in your area',
      phone: 'Contact local emergency services',
      specialties: ['Emergency Care', 'General Medicine'],
      waitingTime: 'Varies by time and department'
    }
  ];
}

function getDefaultHealthcareInfo() {
  return {
    nearbyHospitals: getDefaultHospitals()
  };
}

module.exports = router;