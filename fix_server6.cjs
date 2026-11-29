const fs = require('fs');
let file = fs.readFileSync('server.ts', 'utf8');

const regex = /async function generateAssessmentQuestionsWithGemini\([\s\S]*?\}\s*function generateFallbackQuestions/m;
const correctSignature = `async function generateAssessmentQuestionsWithGemini(client: any, prompt: string) {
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
}

function generateFallbackQuestions`;

file = file.replace(regex, correctSignature);
fs.writeFileSync('server.ts', file);
