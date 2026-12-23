import { ResearchShowMore } from '@/local-db/research/components/interface/ResearchShowMore';
import {
  StyledExportCard,
  StyledExportCardTitle,
} from '@/local-db/research/components/composer/export/ManuscriptExportCard';
import { ManuscriptCslBibliography } from '@/local-db/research/components/ManuscriptCslBibliography';
import { type ManuscriptBundle } from '@/local-db/research/manuscript/manuscriptAssembly';
import { type FormattedBibliographyEntry } from '@/local-db/research/manuscript/manuscriptCitations';

type ManuscriptBibliographyPreviewProps = {
  citationKeys: string[];
  styleId: string;
  fallback: FormattedBibliographyEntry[];
  references: ManuscriptBundle['sourceInput']['references'];
};

export const ManuscriptBibliographyPreview = ({
  citationKeys,
  styleId,
  fallback,
  references,
}: ManuscriptBibliographyPreviewProps) => (
  <StyledExportCard>
    <StyledExportCardTitle>Bibliography as it will print</StyledExportCardTitle>
    <ResearchShowMore
      id="bibliography-preview"
      what={`${references.length} ${references.length === 1 ? 'entry' : 'entries'}`}
    >
      <ManuscriptCslBibliography
        citationKeys={citationKeys}
        styleId={styleId}
        fallback={fallback}
        references={references}
      />
    </ResearchShowMore>
  </StyledExportCard>
);
