export const DEFAULT_PERMISSIONS = [
  // --- Пользователи (Users) ---
  { name: 'user.create', description: 'Создание нового пользователя' },
  { name: 'user.read', description: 'Просмотр списка пользователей' },
  { name: 'user.update', description: 'Редактирование пользователя' },
  { name: 'user.delete', description: 'Удаление пользователя' },

  // --- Роли (Roles) ---
  { name: 'role.create', description: 'Создание новой роли' },
  { name: 'role.read', description: 'Просмотр ролей' },
  { name: 'role.update', description: 'Обновление ролей и прав' }, // Включает assignPermissions
  { name: 'role.delete', description: 'Удаление роли' },

  // --- Филиалы (Branches) ---
  { name: 'branch.create', description: 'Создание филиала' },
  { name: 'branch.read', description: 'Просмотр филиалов' },
  { name: 'branch.update', description: 'Обновление филиала' },
  { name: 'branch.delete', description: 'Удаление филиала' },

  // --- Отделения (Departments) ---
  { name: 'department.create', description: 'Создание отделения' },
  { name: 'department.read', description: 'Просмотр отделений' },

  // --- Тесты (Tests) ---
  { name: 'test.create', description: 'Создание теста' },
  { name: 'test.read', description: 'Просмотр тестов (для управления)' },
  { name: 'test.update', description: 'Редактирование теста' },
  { name: 'test.delete', description: 'Удаление теста' },
  
  // --- Прохождение Тестов (Solutions/Attempts) ---
  { name: 'test.attempt.start', description: 'Начало прохождения теста' },
  { name: 'test.attempt.submit', description: 'Отправка результатов теста' },
  { name: 'test.attempt.read_own', description: 'Просмотр своих результатов' },
  { name: 'test.attempt.delete', description: 'Удаление своих результатов' },

  // --- Аналитика (Analytics) ---
  { name: 'analytics.read.branch', description: 'Просмотр отчета по филиалу' },
  { name: 'analytics.read.department', description: 'Просмотр статистики по отделам' },
  { name: 'analytics.read.user', description: 'Просмотр статистики конкретного пользователя' },
];

export enum PermissionNames {
  // Users
  USER_CREATE = 'user.create',
  USER_READ = 'user.read',
  USER_UPDATE = 'user.update',
  USER_DELETE = 'user.delete',

  // Roles
  ROLE_CREATE = 'role.create',
  ROLE_READ = 'role.read',
  ROLE_UPDATE = 'role.update',
  ROLE_DELETE = 'role.delete',

  // Branches
  BRANCH_CREATE = 'branch.create',
  BRANCH_READ = 'branch.read',
  BRANCH_UPDATE = 'branch.update',
  BRANCH_DELETE = 'branch.delete',

  // Departments
  DEPARTMENT_CREATE = 'department.create',
  DEPARTMENT_READ = 'department.read',

  // Tests (Management)
  TEST_CREATE = 'test.create',
  TEST_READ = 'test.read',
  TEST_UPDATE = 'test.update',
  TEST_DELETE = 'test.delete',

  // Test Attempt (User side)
  TEST_ATTEMPT_START = 'test.attempt.start',
  TEST_ATTEMPT_SUBMIT = 'test.attempt.submit',
  TEST_ATTEMPT_READ_OWN = 'test.attempt.read_own',
  TEST_ATTEMPT_DELETE = 'test.attempt.delete',

  // Analytics
  ANALYTICS_READ_BRANCH = 'analytics.read.branch',
  ANALYTICS_READ_DEPARTMENT = 'analytics.read.department',
  ANALYTICS_READ_USER = 'analytics.read.user',
}
