const express = require('express');
const router = express.Router();
const fetch = require('node-fetch');

// Hospital search endpoint
router.post('/search-hospitals', async (req, res) => {
  try {
    const { location, lat, lng } = req.body;

    if (!location && (!lat || !lng)) {
      return res.status(400).json({ 
        error: 'Location or coordinates are required' 
      });
    }

    let prompt = '';
    if (lat && lng) {
      prompt = `
        Current Location: ${location || 'Unknown location'}
        Coordinates: ${lat}, ${lng}
        
        Find REAL hospitals and medical facilities near this location.
        Provide:
        - Actual hospital names
        - Real addresses
        - Contact numbers
        - Available specialties
        - Emergency services
        - Distance estimates
        
        Only include verified healthcare facilities.
      `;
    } else {
      prompt = `
        Location: ${location}
        
        Please provide REAL hospital and healthcare facility information for this location.
        Include actual hospitals, clinics, and medical centers with:
        - Real names
        - Actual addresses
        - Contact information
        - Medical specialties
        - Operating hours
        - Emergency services availability
        
        Format the response as a structured list with accurate, verifiable information.
        Only include real healthcare facilities that exist in this location.
      `;
    }

    const response = await fetch('https://api.deepseek.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${process.env.DEEPSEEK_API_KEY || 'sk-b548ee3d71434660a4cd3e13de432c58'}`
      },
      body: JSON.stringify({
        model: 'deepseek-chat',
        messages: [
          {
            role: 'system',
            content: 'You are a healthcare information specialist. Provide only real, factual information about hospitals and medical facilities. Include actual names, addresses, and contact information when available. Be accurate and specific.'
          },
          {
            role: 'user',
            content: prompt
          }
        ],
        max_tokens: 2000,
        temperature: 0.7
      })
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`DeepSeek API error: ${response.status} - ${errorText}`);
    }

    const data = await response.json();
    res.json(data);
  } catch (error) {
    console.error('Hospital search error:', error);
    res.status(500).json({ 
      error: 'Failed to search for hospitals',
      message: error.message 
    });
  }
});

// Parse hospital data endpoint
router.post('/parse-hospital-data', (req, res) => {
  try {
    const { aiText, location } = req.body;
    const parsedHospitals = parseHospitalData(aiText, location);
    res.json({ hospitals: parsedHospitals });
  } catch (error) {
    console.error('Parse error:', error);
    res.status(500).json({ 
      error: 'Failed to parse hospital data',
      message: error.message 
    });
  }
});

// Helper function to parse hospital data
const parseHospitalData = (aiText, searchLocation) => {
  const hospitals = [];
  const lines = aiText.split('\n');
  let currentHospital = null;

  lines.forEach((line) => {
    const trimmedLine = line.trim();

    // Look for hospital names
    if (
      trimmedLine &&
      (trimmedLine.includes('Hospital') ||
        trimmedLine.includes('Medical Center') ||
        trimmedLine.includes('Clinic') ||
        trimmedLine.includes('Health') ||
        /^[A-Z][a-z]+(?:\s+[A-Z][a-z]+)*\s+(?:Hospital|Medical|Center|Clinic)/.test(
          trimmedLine
        ))
    ) {
      // Save previous hospital if exists
      if (currentHospital) {
        hospitals.push(currentHospital);
      }

      currentHospital = {
        id: hospitals.length + 1,
        name: trimmedLine
          .replace(/^\d+\.\s*/, '')
          .replace(/[-•*]\s*/, '')
          .trim(),
        address: 'Address information available',
        distance: 'Distance varies',
        rating: 'Check reviews',
        specialties: ['General Healthcare'],
        waitTime: 'Contact for wait times',
        phone: 'Contact facility directly',
        hours: 'Check with facility',
        emergency: 'Contact to verify',
        verified: false
      };
    }

    // Extract address information
    else if (
      currentHospital &&
      (trimmedLine.includes('Address') || trimmedLine.includes('Location'))
    ) {
      const addressMatch = trimmedLine.match(
        /(?:Address|Location)[:\s]*([^\n]+)/i
      );
      if (addressMatch) {
        currentHospital.address = addressMatch[1].trim();
      }
    }

    // Extract phone information
    else if (currentHospital && trimmedLine.includes('Phone')) {
      const phoneMatch = trimmedLine.match(
        /(?:Phone|Contact)[:\s]*([^\n]+)/i
      );
      if (phoneMatch) {
        currentHospital.phone = phoneMatch[1].trim();
      }
    }

    // Extract specialties
    else if (
      currentHospital &&
      (trimmedLine.includes('Special') || trimmedLine.includes('Service'))
    ) {
      const specialtiesMatch = trimmedLine.match(
        /(?:Specialties|Services)[:\s]*([^\n]+)/i
      );
      if (specialtiesMatch) {
        currentHospital.specialties = specialtiesMatch[1]
          .split(',')
          .map((s) => s.trim())
          .filter((s) => s);
      }
    }
  });

  // Add the last hospital
  if (currentHospital) {
    hospitals.push(currentHospital);
  }

  // If no hospitals found in parsing, return default structured data
  if (hospitals.length === 0) {
    return getDefaultHospitals(searchLocation);
  }

  return hospitals.slice(0, 6); // Limit to 6 hospitals
};

const getDefaultHospitals = (location) => {
  return [
    {
      id: 1,
      name: `General Hospital - ${location}`,
      address: `Please search for hospitals in ${location}`,
      distance: 'Distance varies',
      rating: 'Check local reviews',
      specialties: ['Emergency Care', 'General Medicine'],
      waitTime: 'Contact for current wait times',
      phone: 'Contact local directory',
      hours: 'Varies by department',
      emergency: 'Yes',
      verified: false
    },
    {
      id: 2,
      name: `Community Medical Center - ${location}`,
      address: `Search healthcare facilities in ${location}`,
      distance: 'Check location',
      rating: 'See online reviews',
      specialties: ['Primary Care', 'Urgent Care'],
      waitTime: 'Call for availability',
      phone: 'Contact facility',
      hours: 'Typically 8AM-8PM',
      emergency: 'Limited hours',
      verified: false
    },
    {
      id: 3,
      name: `Local Healthcare Facility - ${location}`,
      address: `Find medical centers in ${location}`,
      distance: 'Use maps for distance',
      rating: 'Research online',
      specialties: ['General Practice', 'Specialist Referrals'],
      waitTime: 'Appointment based',
      phone: 'Search local listings',
      hours: 'Business hours',
      emergency: 'No',
      verified: false
    }
  ];
};

module.exports = router;