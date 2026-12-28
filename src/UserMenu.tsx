import { ChevronDownIcon, LogoutIcon, UserIcon, UsersIcon } from './icons';
import type { AuthUser } from './serverApi';
import { useDropdown } from './useDropdown';

type UserMenuProps = {
  user: AuthUser;
  onManageUsers: () => void;
  onLogout: () => void;
};

export function UserMenu({ user, onManageUsers, onLogout }: UserMenuProps) {
  const menu = useDropdown<HTMLDivElement>();

  return (
    <div className="menu-wrap user-menu" ref={menu.ref}>
      <button
        type="button"
        className="btn btn-ghost user-menu-btn"
        aria-label={`Account menu (${user.username})`}
        aria-haspopup="menu"
        aria-expanded={menu.open}
        onClick={() => menu.setOpen((open) => !open)}
      >
        <UserIcon size={18} />
        <span className="user-menu-name">{user.username}</span>
        <ChevronDownIcon size={14} />
      </button>
      {menu.open && (
        <div className="menu-dropdown user-menu-dropdown" role="menu" aria-label="Account">
          <div className="menu-heading">
            <span className="menu-heading-name">{user.username}</span>
            <span className="menu-heading-role">{user.role === 'admin' ? 'Admin' : 'User'}</span>
          </div>
          {user.role === 'admin' && (
            <button
              type="button"
              role="menuitem"
              className="menu-item"
              onClick={() => {
                menu.setOpen(false);
                onManageUsers();
              }}
            >
              <UsersIcon size={16} />
              User management
            </button>
          )}
          <button
            type="button"
            role="menuitem"
            className="menu-item"
            onClick={() => {
              menu.setOpen(false);
              onLogout();
            }}
          >
            <LogoutIcon size={16} />
            Sign out
          </button>
        </div>
      )}
    </div>
  );
}
