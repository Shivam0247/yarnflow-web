/* eslint-disable */
// PurchaseOrderEntry — converted 1:1 from the YarnFlow design (PurchaseOrderEntry.dc.html).
// Markup, styles, sample data and behaviour are identical to the design.
import { Fragment } from 'react';
import { DCLogic, useTheme } from '@/dc/runtime';
import OrderEntry from '@/components/OrderEntry/OrderEntry';



/* ----- screen logic (same as the design) ----- */
/** Purchase order entry: the old software's order form (FrmOrderGst) — see OrderEntry. */
class Component extends DCLogic {
  renderVals() { return { theme: this.props.theme ?? 'dark', mode: this.props.mode || '' }; }
}

/* ----- view ----- */
class PurchaseOrderEntryView extends Component {
  render() {
    const v = this.renderVals() || {};
    return (
      <>
        
      <OrderEntry kind="purchase" mode={v.mode} />
      </>
    );
  }
}

export default function PurchaseOrderEntry(props) {
  const theme = useTheme();
  return <PurchaseOrderEntryView {...props} theme={theme} />;
}
