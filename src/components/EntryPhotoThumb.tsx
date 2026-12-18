import React, { useEffect, useState } from 'react';
import { Image as ImageIcon } from 'lucide-react';
import { getOfflinePhotoUrl } from '../lib/offlineMedia';

interface EntryPhotoThumbProps {
  entryId: string;
  fotoUrl?: string;
  alt: string;
  className?: string;
}

export const EntryPhotoThumb: React.FC<EntryPhotoThumbProps> = ({
  entryId,
  fotoUrl,
  alt,
  className = 'h-12 w-12 rounded-xl object-cover',
}) => {
  const [resolvedUrl, setResolvedUrl] = useState<string | null>(() => {
    if (fotoUrl && !fotoUrl.startsWith('offline://')) return fotoUrl;
    return null;
  });
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    let createdObjectUrl: string | null = null;
    setFailed(false);

    if (fotoUrl && !fotoUrl.startsWith('offline://')) {
      setResolvedUrl(fotoUrl);
      return;
    }

    if (fotoUrl?.startsWith('offline://')) {
      void getOfflinePhotoUrl(entryId).then((url) => {
        if (!active) {
          if (url) URL.revokeObjectURL(url);
          return;
        }
        createdObjectUrl = url;
        setResolvedUrl(url);
      });
    } else {
      setResolvedUrl(null);
    }

    return () => {
      active = false;
      if (createdObjectUrl) {
        URL.revokeObjectURL(createdObjectUrl);
      }
    };
  }, [entryId, fotoUrl]);

  if (!fotoUrl || failed || !resolvedUrl) {
    if (!fotoUrl) return null;
    return (
      <div
        className={`flex items-center justify-center bg-stone-100 dark:bg-stone-800 text-stone-400 ${className}`}
        aria-label={alt}
      >
        <ImageIcon className="h-5 w-5" />
      </div>
    );
  }

  return (
    <img
      src={resolvedUrl}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
};
