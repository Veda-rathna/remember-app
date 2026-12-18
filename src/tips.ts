// One helpful tip for every empty place: what it is for, an example, and a button label.
import type { LineName } from './ui'

export interface Tip { title: string; text: string; example?: string; icon: LineName; actionLabel?: string }

export const TIPS: Record<string, Tip> = {
  'home-today': { title: 'Nothing due today', text: 'Things due today show up here. Add a task or a bill and Remember reminds you.', example: 'Pay electricity bill on the 10th', icon: 'check', actionLabel: 'New task' },
  'calendar': { title: 'Nothing in this view', text: 'Tasks with a date and time appear on the calendar.', example: 'Doctor appointment tomorrow 4:30pm', icon: 'calendar', actionLabel: 'New task' },
  'tasks-active': { title: 'No tasks yet', text: 'Keep chores, bills and calls in one list, and get reminded before they are due.', example: 'Pay rent 15k on 5th every month', icon: 'tasks', actionLabel: 'New task' },
  'tasks-inbox': { title: 'Inbox is clear', text: 'Nothing to sort. Quick add without a date lands here.', example: 'Call the plumber', icon: 'tasks' },
  'tasks-done': { title: 'Nothing done yet', text: 'Tasks you finish are kept here, so you can look back or bring one back.', example: 'Finish a task and it moves here', icon: 'check', actionLabel: 'New task' },
  'tasks-archived': { title: 'Nothing archived', text: 'Tasks you archive land here.', icon: 'box' },
  'tasks-plans': { title: 'No plans yet', text: 'A plan is a schedule of many tasks, like a study or training plan. Ask ChatGPT or Claude for a CSV, then import it.', example: 'A 30-day DSA practice plan', icon: 'scroll', actionLabel: 'Import schedule' },
  'track-habits': { title: 'Build a habit', text: 'Add something you want to do regularly. Tap it each day to keep your streak going.', example: 'Gym 6am daily', icon: 'repeat', actionLabel: 'New habit' },
  'track-focus': { title: 'No focus sessions yet', text: 'Run a timer on one task at a time. Each finished session is counted here.', example: '25 minutes on Ooty trip booking', icon: 'clock', actionLabel: 'Start a focus session' },
  'track-review': { title: 'No reviews yet', text: 'Once a week, look back at what you finished and plan the next week.', example: 'Sunday evening, 5 minutes', icon: 'chart', actionLabel: 'Start this week review' },
  'track-goals': { title: 'Set a goal', text: 'A goal brings together the money you save, the steps to take and the habits that help.', example: 'Japan 2027', icon: 'target', actionLabel: 'New goal' },
  'assets': { title: 'No assets yet', text: 'Add your bike, car, AC or water purifier. Templates set up the usual service schedules for you.', example: 'Splendor bike, oil change every 3,000 km', icon: 'assets', actionLabel: 'New asset' },
  'asset-schedules': { title: 'No service schedules', text: 'A schedule reminds you when a service is due, by kilometres or by date.', example: 'Splendor service every 3,000 km or 6 months', icon: 'wrench', actionLabel: 'New schedule' },
  'renewals': { title: 'No renewals yet', text: 'Never miss insurance, PUC or a licence renewal. Remember reminds you 30, 7 and 1 day before.', example: 'Bike insurance, expires 12 March', icon: 'shield', actionLabel: 'New renewal' },
  'money-overview': { title: 'Nothing here yet', text: 'Add your salary and what you spend, and this page shows where your money goes.', example: 'Petrol 500', icon: 'money', actionLabel: 'Add expense' },
  'money-report': { title: 'No spending to report', text: 'The report shows spending by category once you add a few expenses.', example: 'Groceries 2400', icon: 'chart', actionLabel: 'Add expense' },
  'money-bills': { title: 'No bills yet', text: 'Bills and EMIs you add as tasks or subscriptions are listed here with their due dates.', example: 'Home loan EMI 18,500 on 5th every month', icon: 'receipt', actionLabel: 'Add a bill' },
  'money-budgets': { title: 'No budgets yet', text: 'Set a spending limit for a week or month, for everything or one category.', example: 'Food and groceries 3,500 a month', icon: 'chart', actionLabel: 'New budget' },
  'money-savings': { title: 'No savings goals', text: 'Save towards something. Add money each time you put some aside and see how much to save each month.', example: 'Ooty trip 40,000 by October', icon: 'target', actionLabel: 'New savings goal' },
  'money-owed': { title: 'Nobody owes you yet', text: 'Keep track of money you lent or borrowed, and when it should come back.', example: 'Ravi borrowed 2,000 for petrol', icon: 'users', actionLabel: 'Add money owed' },
  'money-groups': { title: 'No groups yet', text: 'Split trip or flat expenses with friends and see who owes whom.', example: 'Ooty trip with 4 friends', icon: 'users', actionLabel: 'New group' },
  'money-trading': { title: 'No trades yet', text: 'Note your buys and sells to see profit and loss in one place.', example: 'Bought 10 Infosys at 1,450', icon: 'chart', actionLabel: 'New trade' },
  'money-income': { title: 'No income added', text: 'Add your salary so Remember can show what you save each month.', example: 'Salary 65,000 on the 1st', icon: 'income', actionLabel: 'Add income' },
  'money-received': { title: 'No received money yet', text: 'Note money you got one time, from anyone, that does not repeat. It is kept apart from your regular income.', example: 'Dad sent me 5,000', icon: 'gift', actionLabel: 'Add received money' },
  'money-expenses': { title: 'No expenses in this period', text: 'Write down what you spend, and see it by day and by category.', example: 'Petrol 500', icon: 'receipt', actionLabel: 'Add expense' },
  'money-subscriptions': { title: 'No subscriptions yet', text: 'Keep streaming, mobile, broadband and gym payments in one place, with a reminder before each renewal.', example: 'Mobile postpaid 399 a month', icon: 'repeat', actionLabel: 'New subscription' },
  'money-networth': { title: 'See what you own and owe', text: 'Add your bank balance, cash and loans. Remember adds your savings, trades and assets, and tracks the total each month.', example: 'Savings account 1,85,000', icon: 'bank', actionLabel: 'New account' },
  'notifications': { title: 'No notifications', text: 'Reminders, bill alerts and your morning brief are kept here.', example: 'Bike insurance expires in 7 days', icon: 'bell' },
  'search': { title: 'Nothing found', text: 'Try a shorter word, or type a sentence like \'Petrol 500\' to add it.', example: 'Petrol 500', icon: 'search' },
}
