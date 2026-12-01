/* eslint-disable */
// Dispatch — converted 1:1 from the YarnFlow design (Dispatch.dc.html).
// Markup, styles, sample data and behaviour are identical to the design.
import { Fragment } from 'react';
import { DCLogic, useTheme } from '@/dc/runtime';
import BillEntry from '@/components/BillEntry/BillEntry';



/* ----- screen logic (same as the design) ----- */
/** Sale bill: the old software's bill form — see BillEntry. */
class Component extends DCLogic {
  renderVals() { return { theme: this.props.theme ?? 'dark' }; }
}

/* ----- view ----- */
class DispatchView extends Component {
  render() {
    const v = this.renderVals() || {};
    return (
      <>
        
      <BillEntry kind="sale" mode="view" />
      </>
    );
  }
}

export default function Dispatch(props) {
  const theme = useTheme();
  return <DispatchView {...props} theme={theme} />;
}
