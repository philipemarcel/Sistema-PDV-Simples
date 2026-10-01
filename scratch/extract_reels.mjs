import fs from 'fs';

const steps = ['3061', '3065', '3069', '3073'];

steps.forEach(step => {
  const filePath = `C:\\Users\\phil\\.gemini\\antigravity\\brain\\1094b6c6-5349-48e3-b4e6-09352fa713fc\\.system_generated\\steps\\${step}\\content.md`;
  const text = fs.readFileSync(filePath, 'utf8');
  console.log(`\n================== STEP ${step} ==================`);
  
  // Find title & description
  const ogTitleMatch = text.match(/<meta property="og:title" content="([^"]+)"/);
  const ogDescMatch = text.match(/<meta property="og:description" content="([^"]+)"/);
  console.log('Title:', ogTitleMatch ? ogTitleMatch[1] : 'N/A');
  console.log('Desc:', ogDescMatch ? ogDescMatch[1] : 'N/A');

  // Search for caption / subtitle URLs or text
  const vttMatches = text.match(/https?:\\?\/\\?[^"'<>\s]+\.(?:vtt|srt)/gi) || [];
  console.log('VTT/SRT matches:', vttMatches.slice(0, 3));

  // Search for relay data or video metadata
  const captionTextMatch = text.match(/"text":"([^"]{20,})"/g);
  if (captionTextMatch) {
    console.log('Sample text matches:', captionTextMatch.slice(0, 5));
  }
});
