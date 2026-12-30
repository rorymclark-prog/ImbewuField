import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import LimaBar from '@/components/LimaBar';
import styles from './review.module.css';

export const metadata: Metadata = {
  title: 'Review AI maps',
  robots: { index: false, follow: false },
};

export default function MapReviewLayout({ children }: { children: ReactNode }) {
  return (
    <div className={styles.review}>
      {children}
      <div className={styles.help}><LimaBar inPlace /></div>
    </div>
  );
}
