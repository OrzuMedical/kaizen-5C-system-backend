export const DEFAULT_PERMISSIONS = [
  // Пользователи
  { name: 'user.create', description: 'Создание нового пользователя' },
  { name: 'user.read_all', description: 'Просмотр списка всех пользователей' },
  { name: 'user.update', description: 'Редактирование пользователя' },
  { name: 'user.delete', description: 'Удаление пользователя' },
  // Роли
  {
    name: 'role.manage',
    description: 'Полное управление ролями и разрешениями',
  },
  // Задачи
  { name: 'test.read_attempt', description: 'Просмотр и прохождение тестов.' },
  { name: 'task.read_own', description: 'Просмотр своих задач' },
];

export enum PermissionNames {
  USER_CREATE = 'user.create',
  USER_READ_ALL = 'user.read_all',
  TEST_READ_ATTEMPT = 'test.read_attempt',
  USER_UPDATE = 'user.update',
  USER_DELETE = 'user.delete',
  ROLE_MANAGE = 'role.manage',
  TASK_READ_OWN = 'task.read_own',
}
