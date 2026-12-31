import { routes } from '@/lib/routes';
import { EMPLOYEES_TITLE } from '../employees/employees-title';

/** The page's title while the record loads, and for an id with no user behind it. */
export const EMPLOYEE_DETAILS_TITLE = 'Employee';

/** The level above it in the header's breadcrumbs: Settings / <the Employees page's title> / <the user>. */
export const EMPLOYEES_LEVEL = [{ label: EMPLOYEES_TITLE, href: routes.settings.employees }];
