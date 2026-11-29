const fs = require('fs');
let file = fs.readFileSync('server.ts', 'utf8');

const funcs = `
function getGeminiClient() {
  if (!process.env.GEMINI_API_KEY) {
    console.warn("Missing GEMINI_API_KEY");
  }
  return new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY || "dummy" });
}

async function extractDocumentText(buffer, fileName, mimeType) {
  const lowerName = fileName.toLowerCase();
  if (lowerName.endsWith('.docx') || mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document') {
    const result = await mammoth.extractRawText({ buffer });
    return result.value;
  }
  return buffer.toString('utf8');
}

async function generateAssessmentQuestionsWithGemini(
  client,
  title,
  subjectCode,
  referenceText,
  distribution,
  modelName
) {
  const prompt = \`Generate an assessment for \${title} (\${subjectCode}).
Reference Material:
\${referenceText || 'None provided'}

Distribution:
- MCQ: \${distribution.mcq}
- Identification: \${distribution.identification}
- Essay: \${distribution.essay}

Return a pure JSON array (no markdown block, just the array) of objects. Each object must have:
{ "id": string, "type": "mcq"|"identification"|"essay", "text": string, "points": number, "options": string[] (if mcq), "correctAnswer": string (if mcq or identification), "rubric": object (if essay), "bloomsLevel": string }\`;

  const response = await client.models.generateContent({
    model: modelName,
    contents: prompt,
    config: {
      responseMimeType: "application/json",
    }
  });

  const text = response.text || "[]";
  try {
    return JSON.parse(text);
  } catch (err) {
    console.error("Gemini JSON parse failed:", err);
    return [];
  }
}

function generateFallbackQuestions(
  title,
  subjectCode,
  referenceText,
  distribution
) {
  const q = [];
  for(let i = 0; i < distribution.mcq; i++) {
     q.push({
       id: \`f_mcq_\${i}\`,
       type: "mcq",
       text: \`Sample MCQ \${i+1} for \${title}\`,
       points: 1,
       options: ["A", "B", "C", "D"],
       correctAnswer: "A",
       bloomsLevel: "knowledge"
     });
  }
  for(let i = 0; i < distribution.identification; i++) {
     q.push({
       id: \`f_id_\${i}\`,
       type: "identification",
       text: \`Sample Identification \${i+1} for \${title}\`,
       points: 1,
       correctAnswer: "Sample",
       bloomsLevel: "understanding"
     });
  }
  for(let i = 0; i < distribution.essay; i++) {
     q.push({
       id: \`f_es_\${i}\`,
       type: "essay",
       text: \`Sample Essay \${i+1} for \${title}\`,
       points: 5,
       rubric: {
         "content": 3,
         "grammar": 2
       },
       bloomsLevel: "analysis"
     });
  }
  return q;
}
`;

const insertPoint = file.indexOf('async function startServer()');
file = file.substring(0, insertPoint) + funcs + "\n" + file.substring(insertPoint);

fs.writeFileSync('server.ts', file);
