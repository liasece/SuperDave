import './styles/style.css';
import { createRuntime } from './scripts/runtime/create-runtime';

/**
 * 浏览器入口只做三件事：引入全局样式、创建组合根、由组合根完成装配与启动。
 * Vue 的挂载由组合根在依赖闭包完整后执行，避免入口先挂出缺少回调的空壳应用。
 */
createRuntime();
