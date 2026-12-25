/*
 * Copyright (c) 2026 Paolo Angelo D. Samson. All rights reserved.
 */

import { AssessmentTest, CadetSubmission, DistributionMatrix } from '../types';

export const defaultDistribution: DistributionMatrix = {
  remembering: { mcq: 2, identification: 1, essay: 0 },
  understanding: { mcq: 2, identification: 1, essay: 0 },
  applying: { mcq: 2, identification: 1, essay: 1 },
  analyzing: { mcq: 1, identification: 0, essay: 1 },
  evaluating: { mcq: 1, identification: 0, essay: 1 },
  creating: { mcq: 0, identification: 0, essay: 1 }
};

export const sampleTests: AssessmentTest[] = [];

export const sampleSubmissions: CadetSubmission[] = [];
