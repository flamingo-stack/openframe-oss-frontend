'use client';

import { InfoCell } from '@/app/components/shared/info-cell';

export interface IncidentAttackTechnique {
  id: string;
  name: string;
  url: string;
}

export function IncidentAttackTechniqueLink({ technique }: { technique: IncidentAttackTechnique }) {
  const { id, name, url } = technique;
  return <InfoCell label="MITRE ATT&CK" value={`${id} · ${name}`} href={url} />;
}
