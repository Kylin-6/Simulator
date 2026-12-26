import {formatControl,frameSeason,type Frame} from './types';
import './controlScore.css';

export function ControlScore({frame}:{frame:Frame}){
  if(frameSeason(frame)!=='2027')return null;
  return <div className="control-score" role="group" aria-label="累计控制度，左红方，右蓝方">
    <b>{formatControl(frame.teams.red.control)}</b>
    <span>控制度</span>
    <b>{formatControl(frame.teams.blue.control)}</b>
  </div>;
}
