import type {
  MatchCategory,
  SponsorshipStatus,
  JobRiskFlag,
  MatchWeights,
} from './types';

export function classifySponsorship(text: string): SponsorshipStatus {
  const lower = text.toLowerCase();
  if (
    /no\s+visa\s+sponsorship|cannot\s+sponsor|not\s+able\s+to\s+sponsor|without\s+sponsorship|sponsorship\s+is\s+not\s+available|must\s+already\s+have\s+work\s+authorization/i.test(
      lower
    )
  ) {
    return 'not_offered';
  }
  if (
    /visa\s+sponsorship\s+(provided|available|included|offered)|we\s+sponsor\s+visas|relocation\s+and\s+visa\s+sponsorship\s+available|tier\s*2\s+sponsorship|h-?1b\s+sponsorship\s+available/i.test(
      lower
    )
  ) {
    return 'confirmed';
  }
  if (
    /visa\s+sponsorship|relocation\s+support|work\s+permit\s+support|global\s+relocation/i.test(
      lower
    )
  ) {
    return 'explicitly_stated';
  }
  return 'not_specified';
}

export function detectJobRisk(params: {
  title: string;
  company: string;
  description: string;
  applicationUrl: string;
}): JobRiskFlag {
  const combined = `${params.title} ${params.description}`.toLowerCase();
  if (
    /pay\s+a\s+fee|registration\s+fee|whatsapp\s+only|telegram\s+interview|wire\s+transfer|crypto\s+deposit|gift\s+card|send\s+bank\s+details/i.test(
      combined
    )
  ) {
    return 'suspicious';
  }
  if (
    /position\s+filled|no\s+longer\s+accepting\s+applications|job\s+expired|closed\s+vacancy/i.test(
      combined
    )
  ) {
    return 'expired';
  }
  if (!params.company.trim() || params.description.trim().length < 60 || !params.applicationUrl.trim()) {
    return 'incomplete_details';
  }
  return 'verified_source';
}

export function classifyRemoteScope(
  location: string,
  description: string
): 'international_remote' | 'country_remote' | 'hybrid' | 'onsite' {
  const combined = `${location} ${description}`.toLowerCase();
  if (/hybrid/i.test(combined)) return 'hybrid';
  if (
    /worldwide|anywhere|global\s+remote|remote\s*\(global\)|international\s+remote|work\s+from\s+anywhere/i.test(
      combined
    )
  ) {
    return 'international_remote';
  }
  if (/remote/i.test(combined)) {
    return 'country_remote';
  }
  return 'onsite';
}

export function categorizeMatchScore(score: number): MatchCategory {
  if (score >= 85) return 'Excellent match';
  if (score >= 70) return 'Strong match';
  if (score >= 50) return 'Moderate match';
  if (score >= 30) return 'Weak match';
  return 'Not eligible';
}

export function computeWeightedScore(
  subscores: {
    skills: number;
    experience: number;
    education: number;
    responsibilities: number;
    preferences: number;
    other: number;
  },
  weights: MatchWeights
): number {
  const totalWeight =
    weights.skills +
    weights.experience +
    weights.education +
    weights.responsibilities +
    weights.preferences +
    weights.other;
  if (totalWeight <= 0) return 0;

  const weighted =
    (subscores.skills * weights.skills +
      subscores.experience * weights.experience +
      subscores.education * weights.education +
      subscores.responsibilities * weights.responsibilities +
      subscores.preferences * weights.preferences +
      subscores.other * weights.other) /
    totalWeight;

  return Math.max(0, Math.min(100, Math.round(weighted)));
}
