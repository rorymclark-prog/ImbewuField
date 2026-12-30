import type { Metadata } from 'next';
import type { ReactNode } from 'react';

export const metadata: Metadata = {
  title: 'Review AI maps',
  robots: { index: false, follow: false },
};

export default function MapReviewLayout({ children }: { children: ReactNode }) {
  return children;
}
