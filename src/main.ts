import './ui/styles.css';
import { startApp } from './ui/app';
import { registerSw } from './ui/sw-register';

startApp(document.getElementById('app')!);
registerSw();
