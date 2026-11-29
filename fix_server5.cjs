const fs = require('fs');
let file = fs.readFileSync('server.ts', 'utf8');

const wrongSignature = `async function generateAssessmentQuestionsWithGemini(
  client,
  title,
  subjectCode,
  referenceText,
  distribution,
  modelName
) {
  const prompt = \\\`Generate an assessment for \\\${title} (\\\${subjectCode}).
Reference Material:
\\\${referenceText || 'None provided'}

Distribution:
- MCQ: \\\${distribution.mcq}
- Identification: \\\${distribution.identification}
- Essay: \\\${distribution.essay}

Return a pure JSON array (no markdown block, just the array) of objects. Each object must have:
{ "id": string, "type": "mcq"|"identification"|"essay", "text": string, "points": number, "options": string[] (if mcq), "correctAnswer": string (if mcq or identification), "rubric": object (if essay), "bloomsLevel": string }\\\`;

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
}`;

const correctSignature = `async function generateAssessmentQuestionsWithGemini(client, prompt) {
  let modelUsed = "gemini-2.5-pro";
  let response;
  try {
    response = await client.models.generateContent({
      model: modelUsed,
      contents: prompt,
      config: {
        responseMimeType: "application/json",
      }
    });
  } catch (e) {
    modelUsed = "gemini-2.5-flash";
    response = await client.models.generateContent({
      model: modelUsed,
      contents: prompt,
      config: {
        responseMimeType: "application/json",
      }
    });
  }

  const text = response.text || "[]";
  try {
    const data = JSON.parse(text);
    return { questions: data.questions || data, modelUsed };
  } catch (err) {
    console.error("Gemini JSON parse failed:", err);
    return { questions: [], modelUsed };
  }
}`;

file = file.replace(wrongSignature, correctSignature);
fs.writeFileSync('server.ts', file);
