/* eslint-disable */
// SalesOrderEntry — converted 1:1 from the YarnFlow design (SalesOrderEntry.dc.html).
// Markup, styles, sample data and behaviour are identical to the design.
import { Fragment } from 'react';
import { DCLogic, useTheme } from '@/dc/runtime';
import OrderEntry from '@/components/OrderEntry/OrderEntry';



/* ----- screen logic (same as the design) ----- */
/** Sales order entry: the old software's order form (FrmOrderGst) — see OrderEntry. */
class Component extends DCLogic {
  renderVals() { return { theme: this.props.theme ?? 'dark', mode: this.props.mode || '' }; }
}

/* ----- view ----- */
class SalesOrderEntryView extends Component {
  render() {
    const v = this.renderVals() || {};
    return (
      <>
        
      <OrderEntry kind="sale" mode={v.mode} />
      </>
    );
  }
}

export default function SalesOrderEntry(props) {
  const theme = useTheme();
  return <SalesOrderEntryView {...props} theme={theme} />;
}
