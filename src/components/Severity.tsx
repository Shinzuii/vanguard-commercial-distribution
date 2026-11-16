import { Badge, SeverityBadge } from '@/components/ui';
import { ShieldX, SearchCheck } from 'lucide-react';

export const Priority = ({ severity }: { severity: string }) => <SeverityBadge severity={severity.toLowerCase()} />;
export const CategoryBadge = ({ category }: { category: string }) =>
  category === 'confirmed_error'
    ? <Badge tone="danger" icon={<ShieldX className="h-3 w-3" aria-hidden />}>Confirmed data error</Badge>
    : <Badge tone="warning" icon={<SearchCheck className="h-3 w-3" aria-hidden />}>Needs review</Badge>;
