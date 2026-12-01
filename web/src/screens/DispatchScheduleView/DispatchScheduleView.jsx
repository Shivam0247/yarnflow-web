/* eslint-disable */
// DispatchScheduleView — converted 1:1 from the YarnFlow design (DispatchScheduleView.dc.html).
// Markup, styles, sample data and behaviour are identical to the design.
import { Fragment } from 'react';
import { DCLogic, useTheme } from '@/dc/runtime';
import ScheduleEntry from '@/components/ScheduleEntry/ScheduleEntry';



/* ----- screen logic (same as the design) ----- */
/** Dispatch schedule: the old software's dispatch schedule form (FrmDispatchSchedule) — see ScheduleEntry. */
class Component extends DCLogic {
  renderVals() { return { theme: this.props.theme ?? 'dark' }; }
}

/* ----- view ----- */
class DispatchScheduleViewView extends Component {
  render() {
    const v = this.renderVals() || {};
    return (
      <>
        
      <ScheduleEntry mode="view" />
      </>
    );
  }
}

export default function DispatchScheduleView(props) {
  const theme = useTheme();
  return <DispatchScheduleViewView {...props} theme={theme} />;
}
