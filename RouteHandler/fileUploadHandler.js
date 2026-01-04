const express = require('express');
const router = express.Router();
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { createWorker } = require('tesseract.js');
const mammoth = require('mammoth');
const pdfParse = require('pdf-parse');
const fetch = require('node-fetch');

// Configure multer for file uploads
const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    const uploadDir = 'uploads/medical-reports';
    if (!fs.existsSync(uploadDir)) {
      fs.mkdirSync(uploadDir, { recursive: true });
    }
    cb(null, uploadDir);
  },
  filename: function (req, file, cb) {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
    cb(null, uniqueSuffix + path.extname(file.originalname));
  }
});

const fileFilter = (req, file, cb) => {
  const allowedTypes = [
    'image/jpeg',
    'image/jpg',
    'image/png',
    'image/webp',
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'text/plain'
  ];
  
  if (allowedTypes.includes(file.mimetype)) {
    cb(null, true);
  } else {
    cb(new Error('Invalid file type. Only images, PDFs, and documents are allowed.'), false);
  }
};

const upload = multer({
  storage: storage,
  fileFilter: fileFilter,
  limits: {
    fileSize: 10 * 1024 * 1024 // 10MB limit
  }
});

// Helper function to extract text from images using OCR
async function extractTextFromImage(imagePath) {
  try {
    const worker = await createWorker('eng');
    const { data: { text } } = await worker.recognize(imagePath);
    await worker.terminate();
    return text;
  } catch (error) {
    console.error('OCR Error:', error);
    return null;
  }
}

// Helper function to extract text from PDF
async function extractTextFromPDF(pdfPath) {
  try {
    const dataBuffer = fs.readFileSync(pdfPath);
    const data = await pdfParse(dataBuffer);
    return data.text;
  } catch (error) {
    console.error('PDF Parse Error:', error);
    return null;
  }
}

// Helper function to extract text from DOC/DOCX
async function extractTextFromDocx(docxPath) {
  try {
    const result = await mammoth.extractRawText({ path: docxPath });
    return result.value;
  } catch (error) {
    console.error('Docx Parse Error:', error);
    return null;
  }
}

// Helper function to extract text from TXT
function extractTextFromTxt(txtPath) {
  try {
    return fs.readFileSync(txtPath, 'utf-8');
  } catch (error) {
    console.error('TXT Read Error:', error);
    return null;
  }
}

// Main file upload and analysis endpoint
router.post('/upload-analyze', upload.single('medicalFile'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ 
        success: false, 
        error: 'No file uploaded' 
      });
    }

    // Parse JSON data from form-data
    let symptoms = [];
    let userInfo = {};
    
    if (req.body.symptoms) {
      try {
        symptoms = JSON.parse(req.body.symptoms);
      } catch (e) {
        console.error('Error parsing symptoms:', e);
      }
    }
    
    if (req.body.userInfo) {
      try {
        userInfo = JSON.parse(req.body.userInfo);
      } catch (e) {
        console.error('Error parsing userInfo:', e);
      }
    }

    const filePath = req.file.path;
    const fileType = req.file.mimetype;

    console.log('Processing file:', req.file.filename, 'Type:', fileType);
    console.log('Symptoms count:', symptoms.length);
    console.log('User info:', userInfo);

    // Extract text based on file type
    let extractedText = '';
    
    if (fileType.startsWith('image/')) {
      extractedText = await extractTextFromImage(filePath);
    } else if (fileType === 'application/pdf') {
      extractedText = await extractTextFromPDF(filePath);
    } else if (fileType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document') {
      extractedText = await extractTextFromDocx(filePath);
    } else if (fileType === 'text/plain') {
      extractedText = extractTextFromTxt(filePath);
    }

    if (!extractedText) {
      return res.status(400).json({
        success: false,
        error: 'Could not extract text from file'
      });
    }

    // Analyze the extracted text with DeepSeek AI
    const analysisResult = await analyzeFileWithAI(extractedText, symptoms, userInfo, req.file);

    // Clean up the uploaded file after processing
    fs.unlink(filePath, (err) => {
      if (err) console.error('File cleanup error:', err);
    });

    res.json({
      success: true,
      results: analysisResult,
      fileInfo: {
        originalName: req.file.originalname,
        size: req.file.size,
        type: req.file.mimetype,
        extractedTextLength: extractedText.length
      }
    });

  } catch (error) {
    console.error('File upload error:', error);
    
    // Clean up file if it exists
    if (req.file && req.file.path) {
      fs.unlink(req.file.path, () => {});
    }
    
    res.status(500).json({
      success: false,
      error: 'File processing failed',
      details: error.message
    });
  }
});

// AI Analysis Function
async function analyzeFileWithAI(extractedText, symptoms, userInfo, fileInfo) {
  try {
    const DEEPSEEK_API_KEY = process.env.DEEPSEEK_API_KEY;

    const prompt = `
      Medical Report Analysis - AI Diagnostic Assistant

      PATIENT INFORMATION:
      - Age: ${userInfo.age || 'Not specified'}
      - Gender: ${userInfo.gender || 'Not specified'}
      - Symptom Duration: ${userInfo.duration || 'Not specified'}
      - Location: ${userInfo.location || 'Not specified'}

      REPORTED SYMPTOMS: ${symptoms.join(', ') || 'None specified'}

      MEDICAL REPORT CONTENT (Extracted from ${fileInfo.originalname}):
      ${extractedText.substring(0, 5000)} ${extractedText.length > 5000 ? '... [truncated]' : ''}

      INSTRUCTIONS:
      Analyze this medical report comprehensively and provide:
      
      1. KEY FINDINGS: Extract and summarize important medical findings, test results, and observations.
      2. POTENTIAL CONDITIONS: List possible medical conditions based on the report findings and symptoms.
      3. ABNORMALITIES: Identify any abnormal values, findings, or concerning patterns.
      4. RECOMMENDATIONS: Provide specific medical recommendations based on the report.
      5. NEXT STEPS: Suggest appropriate next steps or follow-up actions.
      6. EMERGENCY WARNING: If urgent medical attention is needed.

      FORMAT YOUR RESPONSE AS:
      KEY_FINDINGS:
      [List important findings with bullet points]

      POTENTIAL_CONDITIONS:
      1. [Condition Name] | [Confidence Level] | [Severity]
      2. [Condition Name] | [Confidence Level] | [Severity]

      ABNORMALITIES:
      [List abnormal findings]

      RECOMMENDATIONS:
      1. [Specific recommendation]
      2. [Specific recommendation]

      NEXT_STEPS:
      [List next steps]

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
              content: `You are an expert medical AI assistant. You specialize in analyzing medical reports, lab results, and test reports. Provide accurate, professional medical analysis based on the provided medical report content. Always base your analysis on standard medical guidelines and practices.`
            },
            {
              role: 'user',
              content: prompt
            }
          ],
          max_tokens: 3000,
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
    const parsedResults = parseFileAnalysisResponse(aiResponse);
    
    // Get healthcare information
    const healthcareInfo = await getHealthcareInformation(
      userInfo.location,
      parsedResults.potentialConditions || []
    );

    return {
      ...parsedResults,
      ...healthcareInfo,
      analysisDate: new Date().toLocaleDateString(),
      analysisTime: new Date().toLocaleTimeString(),
      source: 'Medical Report Analysis',
      hasMedicalReport: true,
      reportSummary: extractedText.substring(0, 500) + (extractedText.length > 500 ? '...' : '')
    };

  } catch (error) {
    console.error('AI Analysis Error:', error);
    return getDefaultFileAnalysis();
  }
}

// Parse AI response for file analysis
function parseFileAnalysisResponse(aiText) {
  try {
    const results = {
      keyFindings: [],
      potentialConditions: [],
      abnormalities: [],
      recommendations: [],
      nextSteps: [],
      emergencyWarning: false
    };

    // Extract Key Findings
    const keyFindingsMatch = aiText.match(/KEY_FINDINGS:([\s\S]*?)(POTENTIAL_CONDITIONS:|ABNORMALITIES:|RECOMMENDATIONS:|NEXT_STEPS:|EMERGENCY_WARNING:|$)/i);
    if (keyFindingsMatch) {
      results.keyFindings = keyFindingsMatch[1]
        .split('\n')
        .filter(line => line.trim() && (line.includes('-') || line.includes('•') || line.includes('*')))
        .map(line => line.replace(/^[-\s•*]*\s*/, '').trim())
        .slice(0, 10);
    }

    // Extract Potential Conditions
    const conditionsMatch = aiText.match(/POTENTIAL_CONDITIONS:([\s\S]*?)(ABNORMALITIES:|RECOMMENDATIONS:|NEXT_STEPS:|EMERGENCY_WARNING:|$)/i);
    if (conditionsMatch) {
      results.potentialConditions = conditionsMatch[1]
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

    // Extract Abnormalities
    const abnormalitiesMatch = aiText.match(/ABNORMALITIES:([\s\S]*?)(RECOMMENDATIONS:|NEXT_STEPS:|EMERGENCY_WARNING:|$)/i);
    if (abnormalitiesMatch) {
      results.abnormalities = abnormalitiesMatch[1]
        .split('\n')
        .filter(line => line.trim() && line.length > 5)
        .map(line => line.replace(/^[-\s•*]*\s*/, '').trim())
        .slice(0, 10);
    }

    // Extract Recommendations
    const recommendationsMatch = aiText.match(/RECOMMENDATIONS:([\s\S]*?)(NEXT_STEPS:|EMERGENCY_WARNING:|$)/i);
    if (recommendationsMatch) {
      results.recommendations = recommendationsMatch[1]
        .split('\n')
        .filter(line => line.trim() && line.length > 10)
        .map(line => line.replace(/^\d+\.\s*/, '').trim())
        .slice(0, 5);
    }

    // Extract Next Steps
    const nextStepsMatch = aiText.match(/NEXT_STEPS:([\s\S]*?)(EMERGENCY_WARNING:|$)/i);
    if (nextStepsMatch) {
      results.nextSteps = nextStepsMatch[1]
        .split('\n')
        .filter(line => line.trim() && line.length > 10)
        .map(line => line.replace(/^[-\s•*]*\s*/, '').trim())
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
    if (results.keyFindings.length === 0) {
      results.keyFindings = ['Medical report analysis completed. Please review with a healthcare professional.'];
    }
    
    if (results.potentialConditions.length === 0) {
      results.potentialConditions = [
        {
          name: 'Professional Medical Evaluation Required',
          confidence: '100%',
          severity: 'Consult Doctor'
        }
      ];
    }

    return results;

  } catch (error) {
    console.error('Parse Error:', error);
    return getDefaultFileAnalysis();
  }
}

function getDefaultFileAnalysis() {
  return {
    keyFindings: ['Medical report analysis requires professional review.'],
    potentialConditions: [
      {
        name: 'Consult Healthcare Provider',
        confidence: 'Requires professional assessment',
        severity: 'Unknown'
      }
    ],
    abnormalities: ['Please consult a doctor for detailed analysis.'],
    recommendations: [
      'Share this report with your healthcare provider',
      'Follow up with appropriate medical specialists',
      'Schedule a consultation for proper diagnosis'
    ],
    nextSteps: ['Consult a medical professional for accurate diagnosis'],
    emergencyWarning: false
  };
}

// Get healthcare information
async function getHealthcareInformation(location, conditions) {
  try {
    const healthcarePrompt = `
      Based on the patient's location: ${location || 'unknown'}
      And possible medical conditions: ${conditions.map((c) => c.name).join(', ')}
      
      Provide REAL and ACCURATE information about healthcare facilities.
    `;

    const DEEPSEEK_API_KEY = process.env.DEEPSEEK_API_KEY;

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
              content: 'You are a healthcare information specialist.'
            },
            {
              role: 'user',
              content: healthcarePrompt
            }
          ],
          max_tokens: 1500,
          temperature: 0.7
        })
      }
    );

    if (!response.ok) throw new Error('Healthcare info API error');

    const data = await response.json();
    return parseHealthcareResponse(data.choices[0].message.content);
    
  } catch (error) {
    console.error('Healthcare info error:', error);
    return getDefaultHealthcareInfo();
  }
}

function parseHealthcareResponse(aiText) {
  const hospitals = [];
  const lines = aiText.split('\n');

  lines.forEach((line) => {
    if (line.includes('Hospital') || line.includes('Medical Center') || line.includes('Clinic')) {
      hospitals.push({
        name: line.replace(/^\d+\.\s*/, '').trim(),
        address: 'Please search in your area',
        phone: 'Contact local directory',
        specialties: ['General Healthcare'],
        waitingTime: 'Varies'
      });
    }
  });

  return {
    nearbyHospitals: hospitals.length > 0 ? hospitals.slice(0, 3) : getDefaultHospitals()
  };
}

function getDefaultHospitals() {
  return [
    {
      name: 'Local General Hospital',
      address: 'Please search for hospitals in your area',
      phone: 'Contact local directory',
      specialties: ['Emergency Care', 'General Medicine'],
      waitingTime: 'Varies by department'
    }
  ];
}

function getDefaultHealthcareInfo() {
  return {
    nearbyHospitals: getDefaultHospitals()
  };
}

module.exports = router;