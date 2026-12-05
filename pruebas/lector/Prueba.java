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

    /* ---------- Google Wallet ----------
       Avisa distinto que el banco: el comercio va en el título, el
       monto en el cuerpo, no manda número de autorización y dice si
       la tarjeta fue de débito o de crédito. Ese dato es el que
       decide a qué cuenta va el cobro: con débito sale del banco,
       no de la Visa. Sin estas pruebas, que el banco o la billetera
       cambien una palabra se descubre en su teléfono y no aquí. */
    System.out.println("\nY CON LOS DE GOOGLE WALLET\n");

    JSONObject w = Analizador.analizar("ASOCIACION SOLIDARISTA",
      "GTQ10.00 con DEBITO ••3377", "com.google.android.apps.walletnfcrel",
      System.currentTimeMillis(), "kw1");
    ok(w != null, "lee un pago de la billetera", null);
    if(w != null){
      ok(w.optDouble("monto",0) == 10.0, "monto 10.00", w.optDouble("monto",0));
      ok("3377".equals(w.optString("tarjeta")), "los cuatro dígitos tras los puntitos", w.optString("tarjeta"));
      ok("debito".equals(w.optString("clase")), "sabe que fue con débito", "\""+w.optString("clase")+"\"");
      ok("ASOCIACION SOLIDARISTA".equals(w.optString("comercio")),
         "el comercio sale del título", "\""+w.optString("comercio")+"\"");
      ok("gasto".equals(w.optString("tipo")), "es un gasto", w.optString("tipo"));
      ok("alta".equals(w.optString("confianza")), "y es fiable: el monto trae decimales", w.optString("confianza"));
    }

    /* El mismo aviso repostado no puede contar dos veces: Wallet
       actualiza su notificación minutos después. */
    JSONObject w2 = Analizador.analizar("ASOCIACION SOLIDARISTA",
      "GTQ10.00 con DEBITO ••3377", "com.google.android.apps.walletnfcrel",
      System.currentTimeMillis() + 240000, "kw1");
    ok(w != null && w2 != null && w.optString("huella").equals(w2.optString("huella")),
       "repostado cuatro minutos después, misma huella: no se duplica",
       w2 == null ? null : w2.optString("huella"));

    /* Y una compra con la tarjeta de crédito desde la billetera sí
       tiene que ir a la tarjeta. */
    JSONObject wc = Analizador.analizar("MCDONALDS LAS HUERTAS",
      "Q 32.50 con CREDITO ••••8240", "com.google.android.apps.walletnfcrel",
      System.currentTimeMillis(), "kw2");
    ok(wc != null && wc.optDouble("monto",0) == 32.50, "una compra con crédito también se lee",
       wc == null ? null : wc.optDouble("monto",0));
    ok(wc != null && "credito".equals(wc.optString("clase")), "y sabe que fue con crédito",
       wc == null ? null : "\""+wc.optString("clase")+"\"");
    ok(wc != null && "8240".equals(wc.optString("tarjeta")), "con sus cuatro dígitos",
       wc == null ? null : wc.optString("tarjeta"));

    /* Formatos que también manda Wallet según idioma y tarjeta. */
    JSONObject w3 = Analizador.analizar("UBER EATS",
      "Q1,234.56 · Visa ••••8240", "com.google.android.apps.walletnfcrel",
      System.currentTimeMillis(), "kw3");
    ok(w3 != null && w3.optDouble("monto",0) == 1234.56, "miles con coma: Q1,234.56",
       w3 == null ? null : w3.optDouble("monto",0));

    JSONObject w4 = Analizador.analizar("POLLO CAMPERO",
      "$5.99 with DEBIT ••3377", "com.google.android.apps.walletnfcrel",
      System.currentTimeMillis(), "kw4");
    ok(w4 != null && "debito".equals(w4.optString("clase")), "en inglés también distingue el débito",
       w4 == null ? null : "\""+w4.optString("clase")+"\"");
    ok(w4 != null && "USD".equals(w4.optString("moneda")), "y que venía en dólares",
       w4 == null ? null : w4.optString("moneda"));

    /* Un aviso de la billetera que NO es un cobro no debe colarse. */
    JSONObject wx = Analizador.analizar("Google Wallet",
      "Tu tarjeta está lista para pagar sin contacto",
      "com.google.android.apps.walletnfcrel", System.currentTimeMillis(), "kw5");
    ok(wx == null, "un aviso sin monto no se registra", wx == null ? "null" : wx.toString());

    System.out.println("\n" + fallos + " fallo(s)\n");
    System.exit(fallos>0?1:0);
  }
}
