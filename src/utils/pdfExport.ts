/*
 * Copyright (c) 2026 Paolo Angelo D. Samson. All rights reserved.
 */

import { jsPDF } from 'jspdf';
import { AssessmentTest, CadetSubmission, Question } from '../types';

function buildSessionPdf(submission: CadetSubmission, test: AssessmentTest) {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4'
  });

  const pageWidth = 210;
  const pageHeight = 297;
  const margin = 14;
  const contentWidth = 182; // pageWidth - 2 * margin
  const maxContentY = 278; // Leave margin for bottom footer

  let y = margin;

  const renderRunningHeader = () => {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    const subTitle = test.subjectCode ? `${test.subjectCode} • ${test.title}` : test.title;
    const cleanSub = subTitle.length > 50 ? subTitle.slice(0, 50) + '…' : subTitle;
    doc.text(`ASTRA.EDU • Official Examination Transcript: ${cleanSub}`, margin, margin + 2.5);
    doc.text(`Cadet: ${submission.cadetName} (${submission.cadetId})`, pageWidth - margin, margin + 2.5, { align: 'right' });
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.3);
    doc.line(margin, margin + 4.5, pageWidth - margin, margin + 4.5);
  };

  const checkPageBreak = (neededHeight: number) => {
    if (y + neededHeight > maxContentY) {
      doc.addPage();
      y = margin + 8;
      renderRunningHeader();
    }
  };

  // 1. Header Banner - Institutional Navy
  doc.setFillColor(15, 23, 42); // slate-900
  doc.rect(margin, y, contentWidth, 20, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(255, 255, 255);
  doc.text('ASTRA.EDU • CADET EXAMINATION TRANSCRIPT', margin + 4, y + 6);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(203, 213, 225);
  doc.text('ACADEMIC EVALUATION & PROCTORED AUDIT REPORT', margin + 4, y + 11);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7);
  doc.setTextColor(251, 191, 36); // amber-400
  doc.text('OFFICIAL CADET EXAMINATION & PROCTORING AUDIT TRANSCRIPT', margin + 4, y + 16);

  // Receipt ID & Date
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.5);
  doc.setTextColor(148, 163, 184);
  doc.text(`Receipt: ${submission.id}`, pageWidth - margin - 4, y + 7, { align: 'right' });
  doc.text(`Issued: ${new Date().toLocaleDateString()}`, pageWidth - margin - 4, y + 13, { align: 'right' });

  y += 24;

  // 2. Cadet & Course Metadata Card
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(margin, y, contentWidth, 31, 1, 1, 'FD');

  // Left Column
  const leftColX = margin + 4;
  const leftValX = margin + 32;
  const maxLeftValW = 52;

  doc.setFontSize(7);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(100, 116, 139);
  doc.text('CADET NAME:', leftColX, y + 5.5);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  const cadetNameLines = doc.splitTextToSize(submission.cadetName || 'N/A', maxLeftValW);
  doc.text(cadetNameLines[0], leftValX, y + 5.5);

  doc.setFont('helvetica', 'bold');
  doc.setTextColor(100, 116, 139);
  doc.text('CADET ID:', leftColX, y + 12);
  doc.setTextColor(15, 23, 42);
  const cadetIdLines = doc.splitTextToSize(submission.cadetId || 'N/A', maxLeftValW);
  doc.text(cadetIdLines[0], leftValX, y + 12);

  doc.setTextColor(100, 116, 139);
  doc.text('SECTION:', leftColX, y + 18.5);
  doc.setTextColor(15, 23, 42);
  const sectionLines = doc.splitTextToSize(submission.section || 'General Section', maxLeftValW);
  doc.text(sectionLines[0], leftValX, y + 18.5);

  doc.setTextColor(100, 116, 139);
  doc.text('SUBMITTED:', leftColX, y + 25);
  doc.setTextColor(15, 23, 42);
  const subDate = new Date(submission.submittedAt);
  const dateStr = `${subDate.toLocaleDateString()} ${subDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
  doc.text(dateStr, leftValX, y + 25);

  // Vertical divider between columns
  doc.setDrawColor(226, 232, 240);
  doc.line(margin + 88, y + 2, margin + 88, y + 29);

  // Right Column
  const rightColX = margin + 92;
  const rightValX = margin + 126;
  const maxRightValW = contentWidth - 116;

  doc.setTextColor(100, 116, 139);
  doc.text('COURSE / TITLE:', rightColX, y + 5.5);
  doc.setTextColor(15, 23, 42);
  const courseStr = test.subjectCode ? `${test.subjectCode} - ${test.title}` : test.title;
  const courseLines = doc.splitTextToSize(courseStr, maxRightValW);
  doc.text(courseLines[0] + (courseLines.length > 1 ? '…' : ''), rightValX, y + 5.5);

  doc.setTextColor(100, 116, 139);
  doc.text('INSTRUCTOR:', rightColX, y + 12);
  doc.setTextColor(15, 23, 42);
  const instLines = doc.splitTextToSize(test.instructorName || 'Instructor', maxRightValW);
  doc.text(instLines[0], rightValX, y + 12);

  doc.setTextColor(100, 116, 139);
  doc.text('ACCESS CODE:', rightColX, y + 18.5);
  doc.setTextColor(37, 99, 235);
  doc.text(test.accessCode, rightValX, y + 18.5);

  doc.setTextColor(100, 116, 139);
  doc.text('SECURITY AUDIT:', rightColX, y + 25);
  if (submission.violationCount === 0) {
    doc.setTextColor(22, 101, 52);
    doc.text('CLEAN (0 Infractions)', rightValX, y + 25);
  } else {
    doc.setTextColor(225, 29, 72);
    doc.text(`FLAGGED (${submission.violationCount} Infractions)`, rightValX, y + 25);
  }

  y += 35;

  // 3. Score Summary Grid
  const mcqs = test.questions.filter(q => q.format === 'mcq');
  const idents = test.questions.filter(q => q.format === 'identification');
  const essays = test.questions.filter(q => q.format === 'essay');

  const maxMcqPoints = mcqs.reduce((a, b) => a + b.points, 0);
  const maxIdentPoints = idents.reduce((a, b) => a + b.points, 0);
  const maxEssayPoints = essays.reduce((a, b) => a + b.points, 0);

  const earnedIdentScore = submission.identificationScores
    ? Object.values(submission.identificationScores).reduce((a, b) => a + (Number(b) || 0), 0)
    : submission.identificationScore || 0;

  const earnedEssayScore = Object.values(submission.essayScores || {}).reduce((a, b) => a + (Number(b) || 0), 0);

  const isGradedComplete = (idents.length === 0 || submission.identificationScores !== undefined) &&
                           (essays.length === 0 || Object.keys(submission.essayScores || {}).length >= essays.length);

  doc.setFillColor(241, 245, 249);
  doc.setDrawColor(203, 213, 225);
  doc.rect(margin, y, contentWidth, 20, 'FD');

  const cellW = contentWidth / 5;

  // Column Headers
  doc.setFontSize(6.5);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(71, 85, 105);

  doc.text('PART I (MCQ)', margin + cellW * 0.5, y + 5.5, { align: 'center' });
  doc.text('PART II (IDENT)', margin + cellW * 1.5, y + 5.5, { align: 'center' });
  doc.text('PART III (ESSAY)', margin + cellW * 2.5, y + 5.5, { align: 'center' });
  doc.text('TOTAL COMPOSITE', margin + cellW * 3.5, y + 5.5, { align: 'center' });
  doc.text('ACADEMIC VERDICT', margin + cellW * 4.5, y + 5.5, { align: 'center' });

  // Dividers
  doc.setDrawColor(226, 232, 240);
  for (let i = 1; i < 5; i++) {
    doc.line(margin + cellW * i, y + 2, margin + cellW * i, y + 18);
  }

  // Row Values
  doc.setFontSize(7.5);
  doc.setTextColor(15, 23, 42);

  // Col 1: MCQ
  doc.text(`${submission.mcqScore} / ${maxMcqPoints} Pts`, margin + cellW * 0.5, y + 13.5, { align: 'center' });

  // Col 2: Identification
  const identText = (idents.length === 0) ? 'N/A' : (submission.identificationScores ? `${earnedIdentScore} / ${maxIdentPoints} Pts` : 'Pending Review');
  doc.text(identText, margin + cellW * 1.5, y + 13.5, { align: 'center' });

  // Col 3: Essay
  const essayText = (essays.length === 0) ? 'N/A' : (Object.keys(submission.essayScores || {}).length > 0 ? `${earnedEssayScore} / ${maxEssayPoints} Pts` : 'Pending Review');
  doc.text(essayText, margin + cellW * 2.5, y + 13.5, { align: 'center' });

  // Col 4: Total
  const totalPointsEarned = submission.mcqScore + earnedIdentScore + earnedEssayScore;
  doc.setFont('helvetica', 'bold');
  doc.text(`${totalPointsEarned}/${test.totalPoints} (${submission.percentage}%)`, margin + cellW * 3.5, y + 13.5, { align: 'center' });

  // Col 5: Verdict
  doc.setFontSize(7.5);
  if (submission.status === 'auto_submitted_violation') {
    doc.setTextColor(225, 29, 72);
    doc.text('DISQUALIFIED', margin + cellW * 4.5, y + 13.5, { align: 'center' });
  } else if (!isGradedComplete && (idents.length > 0 || essays.length > 0)) {
    doc.setTextColor(217, 119, 6);
    doc.text('UNDER REVIEW', margin + cellW * 4.5, y + 13.5, { align: 'center' });
  } else if (submission.passed) {
    doc.setTextColor(22, 101, 52);
    doc.text('PASSED', margin + cellW * 4.5, y + 13.5, { align: 'center' });
  } else {
    doc.setTextColor(225, 29, 72);
    doc.text('FAILED', margin + cellW * 4.5, y + 13.5, { align: 'center' });
  }

  y += 24;

  // 4. Helper to render questions cleanly
  const renderQuestionSection = (
    title: string,
    badgeText: string,
    questions: Question[],
    startNumber: number
  ) => {
    if (questions.length === 0) return startNumber;

    checkPageBreak(12);
    // Section Header Bar
    doc.setFillColor(30, 41, 59); // slate-800
    doc.rect(margin, y, contentWidth, 6, 'F');

    doc.setFontSize(7.5);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(255, 255, 255);
    doc.text(title, margin + 4, y + 4.2);

    doc.setFontSize(6.5);
    doc.setTextColor(191, 219, 254);
    doc.text(badgeText, pageWidth - margin - 4, y + 4.2, { align: 'right' });
    y += 8.5;

    const innerWidth = contentWidth - 8; // 174mm
    const boxInnerWidth = innerWidth - 4; // 170mm

    questions.forEach((q, idx) => {
      const itemNum = startNumber + idx;
      const cadetAns = submission.responses?.[q.id] || '';

      const getMcqOptionText = (ansKey?: string) => {
        if (!ansKey || !q.options || q.options.length === 0) return '';
        const clean = ansKey.trim().toUpperCase();
        if (/^[A-D]$/.test(clean)) {
          const optIdx = clean.charCodeAt(0) - 65;
          return q.options[optIdx] ? `[${clean}] ${q.options[optIdx]}` : clean;
        }
        if (/^\d+$/.test(clean)) {
          const optIdx = parseInt(clean, 10);
          const letter = String.fromCharCode(65 + optIdx);
          return q.options[optIdx] ? `[${letter}] ${q.options[optIdx]}` : clean;
        }
        return ansKey;
      };

      // Header Tag text
      const bloomTag = q.bloomLevel ? ` • ${q.bloomLevel.toUpperCase()}` : '';
      const headerTag = `Item #${itemNum} • ${q.format.toUpperCase()}${bloomTag} • (${q.points} Pts)`;

      // Score status badge calculation
      let scoreBadgeText = '';
      let scoreBadgeColor: [number, number, number] = [71, 85, 105];

      if (q.format === 'mcq') {
        const isCorrect = (cadetAns || '').trim().toUpperCase() === (q.correctAnswer || '').trim().toUpperCase();
        if (isCorrect) {
          scoreBadgeText = `✓ Correct (+${q.points} Pts)`;
          scoreBadgeColor = [22, 101, 52]; // green
        } else {
          scoreBadgeText = `✗ Incorrect (0 / ${q.points} Pts)`;
          scoreBadgeColor = [225, 29, 72]; // red
        }
      } else if (q.format === 'identification') {
        if (submission.identificationScores?.[q.id] !== undefined) {
          const pts = submission.identificationScores[q.id];
          scoreBadgeText = `Awarded: ${pts} / ${q.points} Pts`;
          scoreBadgeColor = pts > 0 ? [22, 101, 52] : [225, 29, 72];
        } else {
          scoreBadgeText = `Pending Evaluation (/ ${q.points} Pts)`;
          scoreBadgeColor = [217, 119, 6]; // amber
        }
      } else if (q.format === 'essay') {
        if (submission.essayScores?.[q.id] !== undefined) {
          const pts = submission.essayScores[q.id];
          scoreBadgeText = `Score: ${pts} / ${q.points} Pts`;
          scoreBadgeColor = pts > 0 ? [22, 101, 52] : [225, 29, 72];
        } else {
          scoreBadgeText = `Pending Evaluation (/ ${q.points} Pts)`;
          scoreBadgeColor = [217, 119, 6];
        }
      }

      // Prepare text lines with exact width wrapping
      doc.setFontSize(8);
      const stemLines: string[] = doc.splitTextToSize(q.stem, innerWidth);

      let cadetAnsText = '';
      if (q.format === 'mcq') {
        const fullCadet = getMcqOptionText(cadetAns);
        cadetAnsText = fullCadet || `[ ${cadetAns || 'NO RESPONSE'} ]`;
      } else {
        cadetAnsText = cadetAns.trim() || 'No response submitted.';
      }
      doc.setFontSize(7.5);
      const cadetAnsLines: string[] = doc.splitTextToSize(cadetAnsText, boxInnerWidth);

      let correctAnsText = '';
      if (q.format === 'mcq') {
        const fullCorrect = getMcqOptionText(q.correctAnswer);
        correctAnsText = fullCorrect || `[ ${q.correctAnswer || ''} ]`;
      } else if (q.format === 'identification') {
        correctAnsText = q.correctAnswer || 'Standard Key';
      } else {
        correctAnsText = q.sampleAnswer || q.correctAnswer || 'Expected model response criteria.';
      }
      doc.setFontSize(7.5);
      const correctAnsLines: string[] = doc.splitTextToSize(correctAnsText, boxInnerWidth);

      // Rubrics for essay
      const rubricLines: string[] = [];
      if (q.format === 'essay' && q.rubrics && q.rubrics.length > 0) {
        q.rubrics.forEach((r, rIdx) => {
          const rText = `• Criterion ${rIdx + 1}: ${r}`;
          const splitR = doc.splitTextToSize(rText, boxInnerWidth);
          rubricLines.push(...splitR);
        });
      }

      // Explanation
      const expText = q.explanation || 'Verified against regulatory reference standards.';
      doc.setFontSize(7);
      const expLines: string[] = doc.splitTextToSize(expText, boxInnerWidth);

      // Instructor Feedback
      const feedbackRaw = (q.format === 'essay' && submission.essayFeedback?.[q.id])
        ? submission.essayFeedback[q.id]
        : (q.format === 'identification' && submission.identificationFeedback?.[q.id])
        ? submission.identificationFeedback[q.id]
        : '';
      const feedbackLines: string[] = feedbackRaw ? doc.splitTextToSize(feedbackRaw, boxInnerWidth) : [];

      // Calculate total item height
      const stemH = stemLines.length * 3.8 + 2;
      const cadetBoxH = cadetAnsLines.length * 3.6 + 7;
      const correctBoxH = correctAnsLines.length * 3.6 + 7;
      const rubricBoxH = rubricLines.length > 0 ? (rubricLines.length * 3.4 + 7) : 0;
      const expBoxH = expLines.length > 0 ? (expLines.length * 3.4 + 7) : 0;
      const feedBoxH = feedbackLines.length > 0 ? (feedbackLines.length * 3.4 + 7) : 0;

      const totalItemH = 7 + stemH + cadetBoxH + correctBoxH + rubricBoxH + expBoxH + feedBoxH + (rubricBoxH ? 2.5 : 0) + (expBoxH ? 2.5 : 0) + (feedBoxH ? 2.5 : 0) + 6;

      // Check if entire question fits on current page; if not, break to fresh page
      if (y + totalItemH > maxContentY && totalItemH <= (maxContentY - (margin + 8))) {
        doc.addPage();
        y = margin + 8;
        renderRunningHeader();
      } else if (y + 35 > maxContentY) {
        doc.addPage();
        y = margin + 8;
        renderRunningHeader();
      }

      const cardStartY = y;

      // Card Header Tag & Score Badge
      doc.setFillColor(241, 245, 249);
      doc.setDrawColor(203, 213, 225);
      doc.rect(margin, y, contentWidth, 5.5, 'FD');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7);
      doc.setTextColor(51, 65, 85);
      doc.text(headerTag, margin + 3, y + 3.8);

      doc.setTextColor(scoreBadgeColor[0], scoreBadgeColor[1], scoreBadgeColor[2]);
      doc.text(scoreBadgeText, pageWidth - margin - 3, y + 3.8, { align: 'right' });
      y += 8;

      // Question Stem
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.setTextColor(15, 23, 42);
      stemLines.forEach((line) => {
        if (y + 4 > maxContentY) {
          doc.addPage();
          y = margin + 8;
          renderRunningHeader();
        }
        doc.text(line, margin + 4, y);
        y += 3.8;
      });
      y += 2;

      // Cadet Response Box
      if (y + cadetBoxH > maxContentY) {
        doc.addPage();
        y = margin + 8;
        renderRunningHeader();
      }
      doc.setFillColor(248, 250, 252);
      doc.setDrawColor(226, 232, 240);
      doc.rect(margin + 2, y, contentWidth - 4, cadetBoxH, 'FD');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.5);
      doc.setTextColor(71, 85, 105);
      doc.text('CADET RESPONSE:', margin + 4, y + 4);

      let cadetTextY = y + 7.5;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(15, 23, 42);
      cadetAnsLines.forEach((line) => {
        doc.text(line, margin + 4, cadetTextY);
        cadetTextY += 3.6;
      });
      y += cadetBoxH + 2.5;

      // Official Key / Model Criteria Box
      if (y + correctBoxH > maxContentY) {
        doc.addPage();
        y = margin + 8;
        renderRunningHeader();
      }
      doc.setFillColor(240, 253, 244); // light emerald
      doc.setDrawColor(187, 247, 208);
      doc.rect(margin + 2, y, contentWidth - 4, correctBoxH, 'FD');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.5);
      doc.setTextColor(22, 101, 52);
      doc.text(q.format === 'essay' ? 'MODEL ANSWER / EVALUATION CRITERIA:' : 'OFFICIAL ANSWER KEY:', margin + 4, y + 4);

      let correctTextY = y + 7.5;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(20, 83, 45);
      correctAnsLines.forEach((line) => {
        doc.text(line, margin + 4, correctTextY);
        correctTextY += 3.6;
      });
      y += correctBoxH + 2.5;

      // Rubrics (if essay)
      if (rubricLines.length > 0) {
        if (y + rubricBoxH > maxContentY) {
          doc.addPage();
          y = margin + 8;
          renderRunningHeader();
        }
        doc.setFillColor(254, 249, 195); // amber-50
        doc.setDrawColor(253, 224, 71);
        doc.rect(margin + 2, y, contentWidth - 4, rubricBoxH, 'FD');

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(6.5);
        doc.setTextColor(161, 98, 7);
        doc.text('SCORING RUBRIC MATRIX:', margin + 4, y + 4);

        let rY = y + 7.5;
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7);
        doc.setTextColor(113, 63, 18);
        rubricLines.forEach((line) => {
          doc.text(line, margin + 4, rY);
          rY += 3.4;
        });
        y += rubricBoxH + 2.5;
      }

      // Explanation Box
      if (expLines.length > 0) {
        if (y + expBoxH > maxContentY) {
          doc.addPage();
          y = margin + 8;
          renderRunningHeader();
        }
        doc.setFillColor(248, 250, 252);
        doc.setDrawColor(226, 232, 240);
        doc.rect(margin + 2, y, contentWidth - 4, expBoxH, 'FD');

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(6.5);
        doc.setTextColor(100, 116, 139);
        doc.text('EXPLANATION & RATIONALE:', margin + 4, y + 4);

        let expY = y + 7.5;
        doc.setFont('helvetica', 'italic');
        doc.setFontSize(7);
        doc.setTextColor(71, 85, 105);
        expLines.forEach((line) => {
          doc.text(line, margin + 4, expY);
          expY += 3.4;
        });
        y += expBoxH + 2.5;
      }

      // Assessor Remarks (if any)
      if (feedbackLines.length > 0) {
        if (y + feedBoxH > maxContentY) {
          doc.addPage();
          y = margin + 8;
          renderRunningHeader();
        }
        doc.setFillColor(255, 251, 235);
        doc.setDrawColor(252, 211, 77);
        doc.rect(margin + 2, y, contentWidth - 4, feedBoxH, 'FD');

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(6.5);
        doc.setTextColor(180, 83, 9);
        doc.text('FACULTY ASSESSOR REMARKS:', margin + 4, y + 4);

        let fY = y + 7.5;
        doc.setFont('helvetica', 'italic');
        doc.setFontSize(7);
        doc.setTextColor(146, 64, 14);
        feedbackLines.forEach((line) => {
          doc.text(line, margin + 4, fY);
          fY += 3.4;
        });
        y += feedBoxH + 2.5;
      }

      // Frame the entire question card cleanly if on single page
      if (y > cardStartY) {
        const fullCardHeight = y - cardStartY;
        doc.setDrawColor(203, 213, 225);
        doc.setLineWidth(0.3);
        doc.roundedRect(margin, cardStartY, contentWidth, fullCardHeight, 1, 1, 'S');
      }

      y += 4;
    });

    y += 2;
    return startNumber + questions.length;
  };

  // Render Section by Section
  let currentCounter = 1;
  currentCounter = renderQuestionSection(
    'PART I: MULTIPLE CHOICE QUESTIONS (MCQ)',
    'AUTOMATICALLY SCORED VIA ANSWER KEY',
    mcqs,
    currentCounter
  );

  currentCounter = renderQuestionSection(
    'PART II: IDENTIFICATION QUESTIONS',
    'MANUAL INSTRUCTOR EVALUATION REQUIRED',
    idents,
    currentCounter
  );

  currentCounter = renderQuestionSection(
    'PART III: ESSAY & SYNTHESIZED SCENARIO QUESTIONS',
    'MANUAL INSTRUCTOR RUBRIC EVALUATION REQUIRED',
    essays,
    currentCounter
  );

  // 5. Proctoring Security Audit Log Section
  checkPageBreak(22);
  doc.setFillColor(30, 41, 59);
  doc.rect(margin, y, contentWidth, 6, 'F');
  doc.setFontSize(7.5);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(255, 255, 255);
  doc.text('PROCTORING SECURITY & ACADEMIC INTEGRITY AUDIT LOG', margin + 4, y + 4.2);
  y += 8;

  if (submission.violationLog && submission.violationLog.length > 0) {
    submission.violationLog.forEach((v) => {
      const descLines: string[] = doc.splitTextToSize(v.description, contentWidth - 52);
      const rowH = Math.max(7, descLines.length * 3.6 + 3);
      checkPageBreak(rowH + 2);

      doc.setFillColor(254, 242, 242);
      doc.setDrawColor(254, 202, 202);
      doc.rect(margin, y, contentWidth, rowH, 'FD');

      doc.setTextColor(159, 18, 57);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7);
      const timeStr = new Date(v.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
      doc.text(`[${timeStr}] ${v.type.toUpperCase()}:`, margin + 3, y + 4.5);

      doc.setFont('helvetica', 'normal');
      doc.setTextColor(15, 23, 42);
      let descY = y + 4.5;
      descLines.forEach((line) => {
        doc.text(line, margin + 48, descY);
        descY += 3.6;
      });
      y += rowH + 2;
    });
  } else {
    doc.setFillColor(240, 253, 244);
    doc.setDrawColor(187, 247, 208);
    doc.rect(margin, y, contentWidth, 8, 'FD');
    doc.setTextColor(22, 101, 52);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.text('✓ ZERO SECURITY INFRACTIONS RECORDED. EXAM PERFORMED UNDER SECURE LOCKDOWN.', margin + 4, y + 5.2);
    y += 10;
  }

  // 6. Institutional Signatures Block
  checkPageBreak(28);
  y += 3;
  doc.setDrawColor(203, 213, 225);
  doc.line(margin, y, pageWidth - margin, y);
  y += 5;

  doc.setFontSize(7);
  doc.setTextColor(71, 85, 105);

  const sigColW = contentWidth / 2;

  // Instructor signature line
  doc.line(margin + 12, y + 10, margin + sigColW - 16, y + 10);
  doc.setFont('helvetica', 'bold');
  doc.text(test.instructorName.toUpperCase(), margin + (sigColW - 4) / 2, y + 14, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.text('Faculty Assessor / Instructor Signature', margin + (sigColW - 4) / 2, y + 18, { align: 'center' });

  // Academic Directorate verification line
  doc.line(margin + sigColW + 16, y + 10, pageWidth - margin - 12, y + 10);
  doc.setFont('helvetica', 'bold');
  doc.text('ACADEMIC EXAMINATION BOARD', margin + sigColW + (sigColW - 4) / 2 + 10, y + 14, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.text('Academic Directorate Certification Seal', margin + sigColW + (sigColW - 4) / 2 + 10, y + 18, { align: 'center' });

  // 7. Universal Two-Pass Header & Footer Overlay for ALL Pages
  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    // Footer line
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.3);
    doc.line(margin, pageHeight - 11, pageWidth - margin, pageHeight - 11);

    // Footer text
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.setTextColor(148, 163, 184);
    doc.text('ASTRA.EDU • Cadet Evaluation & Proctoring System • Official Transcript', margin, pageHeight - 7);
    doc.text(`Page ${i} of ${totalPages}`, pageWidth - margin, pageHeight - 7, { align: 'right' });
  }

  const sanitizedCadet = (submission.cadetName || 'Cadet').replace(/[^a-zA-Z0-9]/g, '_');
  const filename = `CadetEval_Result_${sanitizedCadet}_${test.accessCode}_${new Date().toISOString().slice(0, 10)}.pdf`;
  return { doc, filename };
}

export function generateSessionPdf(submission: CadetSubmission, test: AssessmentTest) {
  const { doc, filename } = buildSessionPdf(submission, test);
  doc.save(filename);
}

export function generateSessionPdfBlob(submission: CadetSubmission, test: AssessmentTest): { blob: Blob; filename: string } {
  const { doc, filename } = buildSessionPdf(submission, test);
  const blob = doc.output('blob');
  return { blob, filename };
}

export const exportSessionResultPdf = generateSessionPdf;
