import type { SVGProps } from 'react';
import type { DeviceType } from './types';
import accessPointIcon from '../cisco-network-icons-16/cisco-network-icons-16/svg/access-point.svg?url';
import cctvIndoorIcon from '../cisco-network-icons-16/cisco-network-icons-16/svg/cctv-indoor.svg?url';
import cctvOutdoorIcon from '../cisco-network-icons-16/cisco-network-icons-16/svg/cctv-outdoor.svg?url';
import firewallIcon from '../cisco-network-icons-16/cisco-network-icons-16/svg/firewall.svg?url';
import hubIcon from '../cisco-network-icons-16/cisco-network-icons-16/svg/hub.svg?url';
import internetCloudIcon from '../cisco-network-icons-16/cisco-network-icons-16/svg/internet-cloud.svg?url';
import laptopIcon from '../cisco-network-icons-16/cisco-network-icons-16/svg/laptop.svg?url';
import modemIcon from '../cisco-network-icons-16/cisco-network-icons-16/svg/modem.svg?url';
import nvrIcon from '../cisco-network-icons-16/cisco-network-icons-16/svg/nvr.svg?url';
import pcIcon from '../cisco-network-icons-16/cisco-network-icons-16/svg/pc.svg?url';
import printerIcon from '../cisco-network-icons-16/cisco-network-icons-16/svg/printer.svg?url';
import routerIcon from '../cisco-network-icons-16/cisco-network-icons-16/svg/router.svg?url';
import serverIcon from '../cisco-network-icons-16/cisco-network-icons-16/svg/server.svg?url';
import smartphoneIcon from '../cisco-network-icons-16/cisco-network-icons-16/svg/smartphone.svg?url';
import switchPoeIcon from '../cisco-network-icons-16/cisco-network-icons-16/svg/switch-poe.svg?url';
import switchIcon from '../cisco-network-icons-16/cisco-network-icons-16/svg/switch.svg?url';

type GlyphProps = {
  size?: number;
  className?: string;
  title?: string;
  strokeWidth?: number;
};

const DEVICE_ICON_URLS: Record<DeviceType, string> = {
  internet: internetCloudIcon,
  modem: modemIcon,
  router: routerIcon,
  switch: switchIcon,
  'switch-poe': switchPoeIcon,
  hub: hubIcon,
  'access-point': accessPointIcon,
  firewall: firewallIcon,
  server: serverIcon,
  pc: pcIcon,
  laptop: laptopIcon,
  smartphone: smartphoneIcon,
  printer: printerIcon,
  cctv: cctvIndoorIcon,
  'cctv-outdoor': cctvOutdoorIcon,
  nvr: nvrIcon,
};

export function deviceIconUrl(type: DeviceType): string {
  return DEVICE_ICON_URLS[type];
}

export function DeviceGlyph({ type, size = 48, className, title }: GlyphProps & { type: DeviceType }) {
  return (
    <img
      src={deviceIconUrl(type)}
      width={size}
      height={size}
      className={className}
      alt={title ?? ''}
      aria-hidden={title ? undefined : true}
      draggable={false}
    />
  );
}

function UiIcon({
  children,
  size = 20,
  className,
  ...rest
}: GlyphProps & SVGProps<SVGSVGElement>) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
      focusable="false"
      {...rest}
    >
      {children}
    </svg>
  );
}

type UiIconProps = GlyphProps;

export const HomeIcon = (p: UiIconProps) => (
  <UiIcon {...p}>
    <path d="M4 11.5 12 4l8 7.5" />
    <path d="M6.5 10.5V20h11v-9.5M10 20v-5h4v5" />
  </UiIcon>
);

export const UndoIcon = (p: UiIconProps) => (
  <UiIcon {...p}>
    <path d="M9 7 4.5 11.5 9 16" />
    <path d="M5 11.5h9a5 5 0 0 1 0 10h-3" />
  </UiIcon>
);

export const RedoIcon = (p: UiIconProps) => (
  <UiIcon {...p}>
    <path d="m15 7 4.5 4.5L15 16" />
    <path d="M19 11.5h-9a5 5 0 0 0 0 10h3" />
  </UiIcon>
);

export const OpenIcon = (p: UiIconProps) => (
  <UiIcon {...p}>
    <path d="M3.5 7.5a2 2 0 0 1 2-2h4l2 2.5h7a2 2 0 0 1 2 2V10" />
    <path d="M3.5 9.5v9a2 2 0 0 0 2 2h12.2a2 2 0 0 0 1.9-1.4l2-6a1.5 1.5 0 0 0-1.4-2H6.2a2 2 0 0 0-1.9 1.4L3.5 16" />
  </UiIcon>
);

export const SaveIcon = (p: UiIconProps) => (
  <UiIcon {...p}>
    <path d="M12 3.5v11M7.5 10.5 12 15l4.5-4.5" />
    <path d="M4.5 16.5v2a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-2" />
  </UiIcon>
);

export const CloudSaveIcon = (p: UiIconProps) => (
  <UiIcon {...p}>
    <path d="M7 18a4 4 0 0 1-.6-7.95A6 6 0 0 1 18 9.5a3.5 3.5 0 0 1 .5 6.96" />
    <path d="M12 20v-7M9 16l3-3 3 3" />
  </UiIcon>
);

export const ServerIcon = (p: UiIconProps) => (
  <UiIcon {...p}>
    <rect x="4" y="4" width="16" height="6.5" rx="2" />
    <rect x="4" y="13.5" width="16" height="6.5" rx="2" />
    <path d="M8 7.25h.01M8 16.75h.01" />
  </UiIcon>
);

export const ExportIcon = (p: UiIconProps) => (
  <UiIcon {...p}>
    <path d="M12 15V3.5M7.5 8 12 3.5 16.5 8" />
    <path d="M4.5 13.5v5a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-5" />
  </UiIcon>
);

export const CloseIcon = (p: UiIconProps) => (
  <UiIcon {...p}>
    <path d="M6 6l12 12M18 6 6 18" />
  </UiIcon>
);

export const PlusIcon = (p: UiIconProps) => (
  <UiIcon {...p}>
    <path d="M12 5v14M5 12h14" />
  </UiIcon>
);

export const MinusIcon = (p: UiIconProps) => (
  <UiIcon {...p}>
    <path d="M5 12h14" />
  </UiIcon>
);

export const FitIcon = (p: UiIconProps) => (
  <UiIcon {...p}>
    <path d="M9 4.5H5.5a1 1 0 0 0-1 1V9M15 4.5h3.5a1 1 0 0 1 1 1V9M9 19.5H5.5a1 1 0 0 1-1-1V15M15 19.5h3.5a1 1 0 0 0 1-1V15" />
    <rect x="8.5" y="8.5" width="7" height="7" rx="1" />
  </UiIcon>
);

export const SelectIcon = (p: UiIconProps) => (
  <UiIcon {...p}>
    <path d="M6 4.5 11 19l2.6-5.4L19 11 6 4.5Z" />
  </UiIcon>
);

export const CopyIcon = (p: UiIconProps) => (
  <UiIcon {...p}>
    <rect x="8.5" y="8.5" width="11" height="11" rx="2" />
    <path d="M15.5 8.5v-2a2 2 0 0 0-2-2h-7a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h2" />
  </UiIcon>
);

export const TrashIcon = (p: UiIconProps) => (
  <UiIcon {...p}>
    <path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l.8 11.5a2 2 0 0 0 2 1.9h5.4a2 2 0 0 0 2-1.9L17.5 7M10 10.5v6M14 10.5v6" />
  </UiIcon>
);

export const TextIcon = (p: UiIconProps) => (
  <UiIcon {...p}>
    <path d="M5 6.5V5h14v1.5M12 5v14M8.5 19h7" />
  </UiIcon>
);

export const AreaIcon = (p: UiIconProps) => (
  <UiIcon {...p}>
    <rect x="4" y="6" width="16" height="13" rx="2" strokeDasharray="3 2.5" />
    <path d="M8 10.5h5" />
  </UiIcon>
);

export const TurnIcon = (p: UiIconProps) => (
  <UiIcon {...p}>
    <path d="M20 12a8 8 0 1 1-2.34-5.66" />
    <path d="M20 4.5v4.2h-4.2" />
  </UiIcon>
);

export const StraightenIcon = (p: UiIconProps) => (
  <UiIcon {...p}>
    <path d="M5.5 12h13" />
    <circle cx="4.5" cy="12" r="1.7" />
    <circle cx="19.5" cy="12" r="1.7" />
  </UiIcon>
);

export const ImageIcon = (p: UiIconProps) => (
  <UiIcon {...p}>
    <rect x="3.5" y="5" width="17" height="14" rx="2" />
    <circle cx="8.5" cy="9.5" r="1.4" />
    <path d="m4.5 16 4.5-4 3.5 3 3-2.5 4 3.5" />
  </UiIcon>
);

export const PdfIcon = (p: UiIconProps) => (
  <UiIcon {...p}>
    <path d="M6 3.5h8l4 4V20a.5.5 0 0 1-.5.5h-11A.5.5 0 0 1 6 20V4a.5.5 0 0 1 .5-.5Z" />
    <path d="M14 3.5v4h4M8.5 16.5h7M8.5 13h7" />
  </UiIcon>
);

export const AlertIcon = (p: UiIconProps) => (
  <UiIcon {...p}>
    <path d="M12 4 3 19.5h18L12 4Z" />
    <path d="M12 9.5v4.5M12 16.8v.2" />
  </UiIcon>
);

export const CheckIcon = (p: UiIconProps) => (
  <UiIcon {...p}>
    <path d="m5 12.5 4.5 4.5L19 7" />
  </UiIcon>
);

export const PanelIcon = (p: UiIconProps) => (
  <UiIcon {...p}>
    <rect x="3.5" y="4.5" width="17" height="15" rx="2" />
    <path d="M9 4.5v15" />
    <path d="M5.8 8.5h.9M5.8 11.5h.9" />
  </UiIcon>
);

export const FileIcon = (p: UiIconProps) => (
  <UiIcon {...p}>
    <path d="M6.5 3.5h7l4 4V20a.5.5 0 0 1-.5.5h-10.5A.5.5 0 0 1 6 20V4a.5.5 0 0 1 .5-.5Z" />
    <path d="M13.5 3.5v4h4" />
  </UiIcon>
);

export const UserIcon = (p: UiIconProps) => (
  <UiIcon {...p}>
    <circle cx="12" cy="8.5" r="3.5" />
    <path d="M5 20a7 7 0 0 1 14 0" />
  </UiIcon>
);

export const UsersIcon = (p: UiIconProps) => (
  <UiIcon {...p}>
    <circle cx="9" cy="8.5" r="3.2" />
    <path d="M3.5 19.5a5.5 5.5 0 0 1 11 0M16 5.6a3.2 3.2 0 0 1 0 5.8M17.5 14.2a5.5 5.5 0 0 1 3 5.3" />
  </UiIcon>
);

export const LogoutIcon = (p: UiIconProps) => (
  <UiIcon {...p}>
    <path d="M10 4.5H6a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h4" />
    <path d="M14 8l4 4-4 4M18 12H9" />
  </UiIcon>
);

export const ChevronDownIcon = (p: UiIconProps) => (
  <UiIcon {...p}>
    <path d="m6.5 9.5 5.5 5.5 5.5-5.5" />
  </UiIcon>
);
