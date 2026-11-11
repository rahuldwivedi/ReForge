import React from 'react';

interface FormatIconProps {
  format: string;
  size?: number;
  className?: string;
  style?: React.CSSProperties;
}

export const FormatIcon: React.FC<FormatIconProps> = ({ format, size = 18, className, style }) => {
  const normalized = format.toLowerCase().trim();

  // 1. Android APK
  if (normalized === 'android_apk' || normalized === 'apk' || normalized === '.apk') {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="#3DDC84"
        className={className}
        style={{ verticalAlign: 'middle', flexShrink: 0, ...style }}
        xmlns="http://www.w3.org/2000/svg"
      >
        <path d="M17.52 15.34c-.55 0-1-.45-1-1 0-.55.45-1 1-1s1 .45 1 1c0 .55-.45 1-1 1zm-11.04 0c-.55 0-1-.45-1-1 0-.55.45-1 1-1s1 .45 1 1c0 .55-.45 1-1 1zm11.4-6.02l2-3.46a.42.42 0 00-.15-.57.42.42 0 00-.57.15l-2.02 3.5C15.59 8.41 13.85 8.13 12 8.13s-3.59.29-5.14.83L4.84 5.45a.42.42 0 10-.72.42l2 3.46C2.69 11.23 0 14.9 0 19.13h24c0-4.23-2.69-7.89-6.12-9.8z" />
      </svg>
    );
  }

  // 2. Electron ASAR
  if (normalized === 'electron_asar' || normalized === 'asar' || normalized === '.asar') {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        className={className}
        style={{ verticalAlign: 'middle', flexShrink: 0, ...style }}
        xmlns="http://www.w3.org/2000/svg"
      >
        <ellipse cx="12" cy="12" rx="10" ry="3.8" fill="none" stroke="#22d3ee" strokeWidth="1.6" />
        <ellipse cx="12" cy="12" rx="10" ry="3.8" fill="none" stroke="#22d3ee" strokeWidth="1.6" transform="rotate(60 12 12)" />
        <ellipse cx="12" cy="12" rx="10" ry="3.8" fill="none" stroke="#22d3ee" strokeWidth="1.6" transform="rotate(120 12 12)" />
        <circle cx="12" cy="12" r="2.2" fill="#22d3ee" />
      </svg>
    );
  }

  // 3. Windows PE / COFF / EXE
  if (normalized === 'windows_pe' || normalized === 'exe' || normalized === '.exe' || normalized.includes('windows')) {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="#00a4ef"
        className={className}
        style={{ verticalAlign: 'middle', flexShrink: 0, ...style }}
        xmlns="http://www.w3.org/2000/svg"
      >
        <path d="M0 3.45L9.75 2.1v9.45H0V3.45zm10.95-1.6L24 0v11.55H10.95V1.85zM0 12.6h9.75v9.45L0 20.7V12.6zm10.95 0H24V24l-13.05-1.8V12.6z" />
      </svg>
    );
  }

  // 4. Java JAR Archive
  if (normalized === 'java_jar' || normalized === 'jar' || normalized === '.jar' || normalized.includes('java')) {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        className={className}
        style={{ verticalAlign: 'middle', flexShrink: 0, ...style }}
        xmlns="http://www.w3.org/2000/svg"
      >
        {/* Steam */}
        <path d="M8.2 4.5c.8-1 1.8-1.5 2.8-.5.8.8.4 2-1 2.8-1.2.6-1.5 1.5-.7 2.2.8.6 1.8.4 2.2-.2" fill="none" stroke="#f97316" strokeWidth="1.5" strokeLinecap="round" />
        <path d="M12.5 3c.7-.8 1.6-1.2 2.5-.4.7.7.3 1.6-.9 2.3-1 .5-1.2 1.2-.6 1.8.6.5 1.5.3 1.8-.2" fill="none" stroke="#ea580c" strokeWidth="1.5" strokeLinecap="round" />
        {/* Cup */}
        <path d="M4 11h11a1 1 0 011 1v4a4 4 0 01-4 4H8a4 4 0 01-4-4v-4a1 1 0 011-1z" fill="#f59e0b" />
        {/* Handle */}
        <path d="M16 12.5h1.5a2.5 2.5 0 010 5H15" fill="none" stroke="#f59e0b" strokeWidth="1.8" strokeLinecap="round" />
        {/* Base plate */}
        <path d="M3 21h13" stroke="#f59e0b" strokeWidth="1.6" strokeLinecap="round" />
      </svg>
    );
  }

  // 5. Linux Debian
  if (normalized === 'debian_package' || normalized === 'deb' || normalized === '.deb' || normalized.includes('debian')) {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="#d70a53"
        className={className}
        style={{ verticalAlign: 'middle', flexShrink: 0, ...style }}
        xmlns="http://www.w3.org/2000/svg"
      >
        {/* Debian Spiral Swirl */}
        <path d="M12.3 2.1c-.8.1-1.7.4-2.5.8-2.6 1.3-4.2 3.8-4.4 6.7-.2 3.4 1.8 6.6 4.9 7.8 2.4.9 5.1.5 7.1-1.1 1.7-1.4 2.6-3.5 2.5-5.6 0-.8-.2-1.6-.5-2.3-.2-.5-.8-.7-1.3-.5-.5.2-.7.8-.5 1.3.2.5.3 1.1.3 1.7.1 1.6-.6 3.1-1.9 4.2-1.5 1.2-3.6 1.5-5.4.8-2.3-.9-3.8-3.3-3.7-5.8.1-2.2 1.3-4.1 3.3-5.1.7-.3 1.4-.5 2.2-.6.5 0 .9-.5.9-1s-.4-.9-.9-.9zm-.7 4.2c-1.8.2-3.4 1.5-3.8 3.3-.4 1.6.3 3.3 1.7 4.2 1.1.7 2.4.8 3.6.3 1.1-.4 1.9-1.4 2.1-2.6.2-1.1-.3-2.2-1.2-2.8-.7-.5-1.7-.5-2.4-.1-.5.3-.8.8-.7 1.4.1.5.5.9 1 .8.3-.1.6-.4.5-.7 0-.1.1-.2.2-.2.2 0 .4.2.4.4 0 .4-.3.8-.7.9-.5.2-1.1.1-1.5-.2-.7-.5-1-1.4-.7-2.2.3-.9 1.1-1.6 2.1-1.7 1.2-.2 2.4.5 2.9 1.6.5 1.1.3 2.5-.5 3.5-.9 1.1-2.3 1.6-3.7 1.4-1.6-.2-2.9-1.5-3.2-3.1-.3-1.6.5-3.2 2-4 .5-.3 1.1-.4 1.7-.5.5 0 .9-.5.9-1 0-.5-.4-.9-.9-.9z" />
      </svg>
    );
  }

  // 6. macOS DMG / APP
  if (normalized === 'macos_dmg' || normalized === 'dmg' || normalized === '.dmg' || normalized === 'macos_app_bundle' || normalized.includes('macos') || normalized.includes('apple')) {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="#f8fafc"
        className={className}
        style={{ verticalAlign: 'middle', flexShrink: 0, ...style }}
        xmlns="http://www.w3.org/2000/svg"
      >
        <path d="M18.71 19.5c-.83 1.24-1.71 2.45-3.05 2.47-1.34.03-1.77-.79-3.29-.79-1.53 0-2 .77-3.27.82-1.31.05-2.3-1.32-3.14-2.53C4.25 17 2.94 12.45 4.7 9.39c.87-1.52 2.43-2.48 4.12-2.51 1.28-.02 2.5.87 3.29.87.78 0 2.26-1.07 3.81-.91.65.03 2.47.26 3.64 1.98-.09.06-2.17 1.28-2.15 3.81.03 3.02 2.65 4.03 2.68 4.04-.03.07-.42 1.44-1.38 2.83M15.97 6.37c.64-.78 1.08-1.86.96-2.95-1 .04-2.14.65-2.79 1.42-.57.66-.99 1.74-.86 2.81 1.11.09 2.05-.5 2.69-1.28z" />
      </svg>
    );
  }

  // 7. ELF / Native Binary
  if (normalized === 'elf_binary' || normalized === 'elf' || normalized === '.elf' || normalized === 'native_binary') {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke="#14b8a6"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        className={className}
        style={{ verticalAlign: 'middle', flexShrink: 0, ...style }}
        xmlns="http://www.w3.org/2000/svg"
      >
        <rect x="4" y="4" width="16" height="16" rx="2" fill="rgba(20, 184, 166, 0.15)" />
        <rect x="8" y="8" width="8" height="8" rx="1" fill="#14b8a6" />
        <line x1="9" y1="1" x2="9" y2="4" />
        <line x1="15" y1="1" x2="15" y2="4" />
        <line x1="9" y1="20" x2="9" y2="23" />
        <line x1="15" y1="20" x2="15" y2="23" />
        <line x1="20" y1="9" x2="23" y2="9" />
        <line x1="20" y1="15" x2="23" y2="15" />
        <line x1="1" y1="9" x2="4" y2="9" />
        <line x1="1" y1="15" x2="4" y2="15" />
      </svg>
    );
  }

  // 8. JavaScript Bundle
  if (normalized === 'javascript_bundle' || normalized === 'js' || normalized === '.js') {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        className={className}
        style={{ verticalAlign: 'middle', flexShrink: 0, ...style }}
        xmlns="http://www.w3.org/2000/svg"
      >
        <rect width="24" height="24" rx="4" fill="#F7DF1E" />
        <path
          d="M7.5 17c.5.8 1.2 1.3 2.1 1.3 1.1 0 1.8-.5 1.8-1.3 0-.9-.7-1.3-1.9-1.8l-.6-.3c-1.8-.7-2.9-1.7-2.9-3.6 0-1.8 1.4-3.2 3.6-3.2 1.6 0 2.7.6 3.4 1.8l-1.6 1c-.4-.6-.9-1-1.8-1-.9 0-1.5.5-1.5 1.2 0 .7.6 1.1 1.6 1.5l.6.3c2 .8 3.2 1.8 3.2 3.9 0 2.2-1.7 3.4-4.1 3.4-2.2 0-3.6-1-4.3-2.4l1.4-.9zm7.3 1.3l1.7-1c.4.6.9 1 1.7 1 .9 0 1.5-.5 1.5-1.4V8.5H22v8.8c0 2.2-1.4 3.5-3.6 3.5-1.9 0-3.1-.8-3.6-2.5z"
          fill="#000000"
        />
      </svg>
    );
  }

  // 9. ZIP Source Bundle
  if (normalized === 'zip_archive' || normalized === 'zip' || normalized === '.zip') {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke="#818cf8"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        className={className}
        style={{ verticalAlign: 'middle', flexShrink: 0, ...style }}
        xmlns="http://www.w3.org/2000/svg"
      >
        <path d="M4 4v16a2 2 0 002 2h12a2 2 0 002-2V8l-6-6H6a2 2 0 00-2 2z" fill="rgba(129, 140, 248, 0.1)" />
        <polyline points="14 2 14 8 20 8" />
        {/* Zipper teeth */}
        <line x1="10" y1="9" x2="11.5" y2="9" />
        <line x1="8.5" y1="11" x2="10" y2="11" />
        <line x1="10" y1="13" x2="11.5" y2="13" />
        <line x1="8.5" y1="15" x2="10" y2="15" />
        {/* Zipper pull */}
        <rect x="9" y="16.5" width="2" height="3" rx="0.5" fill="#818cf8" />
      </svg>
    );
  }

  // 10. TAR POSIX Archive
  if (normalized === 'tar_archive' || normalized === 'tar' || normalized === '.tar') {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke="#84cc16"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        className={className}
        style={{ verticalAlign: 'middle', flexShrink: 0, ...style }}
        xmlns="http://www.w3.org/2000/svg"
      >
        <path d="M22 19a2 2 0 01-2 2H4a2 2 0 01-2-2V5a2 2 0 012-2h5l2 3h9a2 2 0 012 2z" fill="rgba(132, 204, 22, 0.12)" />
        <line x1="8" y1="13" x2="16" y2="13" />
        <line x1="8" y1="16" x2="13" y2="16" />
      </svg>
    );
  }

  // Fallback
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      className={className}
      style={{ verticalAlign: 'middle', flexShrink: 0, ...style }}
    >
      <path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z" />
      <polyline points="14 2 14 8 20 8" />
    </svg>
  );
};
