export const PREDEFINED_ROLES = [
  { name: 'super_admin', description: 'Полный доступ ко всем системам.' },
  { name: 'admin', description: 'Управление пользователями и контентом.' },
  { name: 'filial', description: 'Доступ на уровне конкретного филиала.' },
  { name: 'user', description: 'Стандартный пользовательский доступ.' },
];

export enum RoleNames {
  SUPER_ADMIN = 'super_admin',
  ADMIN = 'admin',
  FILIAL = 'filial',
  USER = 'user',
}
