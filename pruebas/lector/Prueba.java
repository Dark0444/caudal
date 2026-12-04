import com.caudal.finanzas.Analizador;
import org.json.JSONObject;
public class Prueba {
  static int fallos = 0;
  static void ok(boolean b, String msg, Object v){
    if(!b) fallos++;
    System.out.println("  " + (b?"✓":"✗") + " " + msg + (v!=null? "  → "+v : ""));
  }
  public static void main(String[] a) throws Exception {
    System.out.println("\nEL LECTOR, CON LOS AVISOS REALES DE PROMERICA\n");

    JSONObject c = Analizador.analizar("Consumo en Cuotas",
      "Consumo con CUOTAS PROMERICA en tarjeta **8240 Monto 3,000.00 QUETZALES en 10 CUOTAS de 300.00 "
      + "Comercio PUNTO NARANJ el 27/11/2026 08:35:15 Aut 018200",
      "com.promerica.gt", System.currentTimeMillis(), "k1");
    ok(c != null, "lee el aviso de compra en cuotas", null);
    if(c != null){
      ok(c.optDouble("monto",0) == 3000.0, "monto total 3,000.00", c.optDouble("monto",0));
      ok("PUNTO NARANJ".equals(c.optString("comercio")), "comercio sin el \"el\" de la fecha", "\""+c.optString("comercio")+"\"");
      ok("2026-11-27".equals(c.optString("fecha")), "fecha 27/11/2026", c.optString("fecha"));
      ok("018200".equals(c.optString("autorizacion")), "autorización", c.optString("autorizacion"));
      ok("alta".equals(c.optString("confianza")), "y la da por fiable", c.optString("confianza"));
      ok(c.optString("textoCrudo").contains("10 CUOTAS de 300.00"),
         "el texto crudo lleva la frase de cuotas, que es la que usa Pulso", null);
    }

    JSONObject n = Analizador.analizar("Consumo",
      "Consumo PROMERICA **8240 Monto 156.20 QUETZALES Comercio SUBWAY 104 PLAZA OBELISCO "
      + "15/09/2026 03:04:43 Aut. 780737.", "com.promerica.gt", System.currentTimeMillis(), "k2");
    ok(n != null && n.optDouble("monto",0) == 156.20, "un consumo normal sigue leyéndose igual",
       n==null?null:n.optDouble("monto",0));
    ok(n != null && "SUBWAY 104 PLAZA OBELISCO".equals(n.optString("comercio")),
       "con su comercio", n==null?null:"\""+n.optString("comercio")+"\"");

    JSONObject pg = Analizador.analizar("Pago",
      "Pago recibido Q739.98 en tu tarjeta ***8240, nuevo pago contado Q0.00",
      "com.promerica.gt", System.currentTimeMillis(), "k3");
    ok(pg != null && "pago".equals(pg.optString("tipo")), "un pago se reconoce como pago", pg==null?null:pg.optString("tipo"));

    System.out.println("\n" + fallos + " fallo(s)\n");
    System.exit(fallos>0?1:0);
  }
}
