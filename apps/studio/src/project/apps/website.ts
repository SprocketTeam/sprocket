import type { Project, PropValue, Scene, SceneNode } from "../model.ts";
import { button, column, label, row } from "../menus.ts";
import { files, fonts } from "../templateAssets.ts";
import {
  addStyles,
  autoload,
  node,
  organize,
  place,
  projectOf,
  scene,
  withCode,
  withModifiers,
  withStyle,
} from "../templateKit.ts";
import { newId } from "../../id";

const INK = "#29302b";
const MUTED = "#626b64";
const PAGE = "#f8f7f3";
const TILE = "#e9eee6";
const GREEN = "#2f6b4c";
const LINE = "#e2e2da";
const WIDTH = 1080;

const art = files("website", {
  coffee: ["png", 18281],
  tea: ["png", 14637],
  icedCoffee: ["png", 14816],
  soda: ["png", 20210],
  croissant: ["png", 46244],
  muffin: ["png", 22123],
  donut: ["png", 27288],
  cupcake: ["png", 22932],
  pancakes: ["png", 42473],
  sandwich: ["png", 14290],
  salad: ["png", 49109],
  soup: ["png", 38204],
});

type Picture = Parameters<typeof art.ref>[0];
type Item = [name: string, about: string, price: number, picture: Picture, popular?: boolean];
const MENU: Record<string, Item[]> = {
  Drinks: [
    ["Coffee", "Medium roast", 3, "coffee", true],
    ["Tea", "Black tea with milk", 3, "tea"],
    ["Iced Coffee", "With whipped cream", 5, "icedCoffee"],
    ["Berry Soda", "With a slice of orange", 4, "soda"],
  ],
  Bakery: [
    ["Croissant", "Baked every morning", 4, "croissant", true],
    ["Muffin", "Banana", 3, "muffin"],
    ["Donut", "Pink icing and sprinkles", 3, "donut"],
    ["Cupcake", "Chocolate and cherry", 4, "cupcake"],
  ],
  Meals: [
    ["Pancakes", "With butter and syrup", 9, "pancakes", true],
    ["Sandwich", "Toasted, with lettuce", 8, "sandwich", true],
    ["Salad", "Greens and tomatoes", 9, "salad"],
    ["Soup", "Carrot, with bread", 7, "soup"],
  ],
};

const HOURS = [
  ["Weekdays", "Monday to Friday", "7 am to 6 pm"],
  ["Weekend", "Saturday and Sunday", "8 am to 4 pm"],
] as const;

/** Website: a header and footer that stay around three subpages, and one Product for each thing on the menu. */
export function website(): Project {
  const components = { id: newId(), name: "Components" };
  const pictureFolder = { id: newId(), name: "Pictures" };
  const font = { id: newId(), name: "Fonts" };

  const title = (name: string, text: string, size: number, props: Record<string, PropValue> = {}) =>
    withStyle(
      node("Heading", name, { text, level: "2", fontSize: size, lineHeight: 1.15, ...props }),
      "Title",
    );
  const muted = (name: string, text: string, props: Record<string, PropValue> = {}) =>
    withStyle(label(name, text, props), "Muted");

  const productRoot = withCode(
    withStyle(
      column(
        "Product",
        [
          withStyle(
            column("PictureTile", [
              node("Image", "Picture", {
                url: art.ref("coffee"),
                width: "100%",
                height: "110",
                fit: "contain",
              }),
            ]),
            "Tile",
          ),
          title("ProductName", "Coffee", 18, { level: "3" }),
          muted("About", "Medium roast", { expand: true }),
          row("Buy", [
            label("Price", "$3", { fontSize: 18, fontWeight: "bold", expand: true }),
            withStyle(button("AddButton", "Add"), "Small Button"),
          ]),
        ],
        { gap: 8, width: "150", expand: true },
      ),
      "Card",
    ),
    `export default class Product extends Container {
  // Which item of Store.menu it shows.
  public index: number = 0;

  private showCount(): void {
    let count: number = Store.menu[this.index].count;
    AddButton.text = count > 0 ? "Add (" + String(count) + ")" : "Add";
  }

  private start() {
    let item: Item = Store.menu[this.index];
    Picture.url = item.picture;
    Picture.alt = item.name;
    ProductName.text = item.name;
    About.text = item.about;
    Price.text = "$" + String(item.price);
    this.showCount();
  }

  @on(AddButton.pressed)
  private onAdd() {
    Store.menu[this.index].count = Store.menu[this.index].count + 1;
    this.showCount();
  }
}`,
  );
  const product: Scene = { ...scene("Product", productRoot), folder: components.id };

  const shelfRoot = withCode(
    row("Shelf", [], { wrap: true, gap: 14, align: "stretch" }),
    `export default class Shelf extends Container {
  public section: string = "Drinks";

  private start() {
    let index: number = 0;
    for (const item of Store.menu) {
      if (item.section === this.section || (this.section === "Popular" && item.popular)) {
        spawn(Product, Shelf, { index: index });
      }
      index = index + 1;
    }
  }
}`,
  );
  const shelf: Scene = { ...scene("Shelf", shelfRoot), folder: components.id };
  const shelfOf = (section: string): SceneNode => ({
    ...place(shelf, `${section}Shelf`),
    fields: { [shelfRoot.scripts![0]!]: { section } },
  });

  const home = scene(
    "Home",
    withCode(
      column(
        "Home",
        [
          row(
            "Hero",
            [
              column(
                "Welcome",
                [
                  title("Headline", "Fresh coffee and breakfast", 46, { level: "1" }),
                  muted("Intro", "Eat in, or order ahead and pick it up.", { fontSize: 18 }),
                  row(
                    "HeroButtons",
                    [
                      button("OrderButton", "Order Now"),
                      withStyle(button("MenuButton", "View Menu"), "Outline"),
                    ],
                    { wrap: true, gap: 10 },
                  ),
                ],
                { gap: 18, width: "300", expand: true },
              ),
              withStyle(
                row(
                  "HeroPicture",
                  [
                    node("Image", "HeroCoffee", {
                      url: art.ref("coffee"),
                      alt: "A cup of coffee",
                      width: "46%",
                      fit: "contain",
                      alignSelf: "center",
                    }),
                    node("Image", "HeroCroissant", {
                      url: art.ref("croissant"),
                      alt: "A croissant",
                      width: "46%",
                      fit: "contain",
                      alignSelf: "center",
                    }),
                  ],
                  {
                    width: "300",
                    expand: true,
                    gap: 12,
                    justify: "center",
                    paddingX: 20,
                    paddingY: 56,
                  },
                ),
                "Tile",
              ),
            ],
            { wrap: true, gap: 32 },
          ),
          column("Popular", [title("PopularTitle", "Popular", 28), shelfOf("Popular")], {
            gap: 14,
          }),
          withStyle(
            column(
              "Hours",
              [
                title("HoursTitle", "Opening Hours", 24),
                ...HOURS.map(([name, days, times]) =>
                  row(name, [
                    label(`${name}Days`, days, { expand: true }),
                    label(`${name}Times`, times, { fontWeight: "bold" }),
                  ]),
                ),
                node("Paragraph", "FindUs", {}, [
                  label("Where", "We're at 123 Main Street."),
                  node("Link", "Directions", {
                    text: "Get directions",
                    url: "https://www.openstreetmap.org/search?query=123%20Main%20Street",
                    color: GREEN,
                  }),
                  label("Call", "or call 555-0100."),
                ]),
              ],
              { gap: 12 },
            ),
            "Card",
          ),
        ],
        { gap: 40 },
      ),
      `OrderButton.pressed.listen(() => {
  subscenes.switchTo("Order");
});

MenuButton.pressed.listen(() => {
  subscenes.switchTo("Menu");
});`,
    ),
  );

  const menu = scene(
    "Menu",
    column(
      "Menu",
      [
        title("MenuTitle", "Menu", 36, { level: "1" }),
        ...Object.keys(MENU).map((section) =>
          column(section, [title(`${section}Title`, section, 24), shelfOf(section)], { gap: 14 }),
        ),
      ],
      { gap: 28 },
    ),
  );

  const lineRoot = withCode(
    row(
      "CartLine",
      [
        withStyle(
          node("Image", "LinePicture", {
            url: art.ref("coffee"),
            width: "64",
            height: "52",
            fit: "contain",
          }),
          "Tile",
        ),
        column(
          "LineText",
          [label("LineName", "Coffee", { fontWeight: "bold" }), muted("LinePrice", "$3")],
          { gap: 0, expand: true },
        ),
        withStyle(button("LessButton", "", { icon: "subtract-line", alt: "One less" }), "Round"),
        label("Count", "1", { width: "26", fontWeight: "bold", horizontalAlign: "center" }),
        withStyle(button("MoreButton", "", { icon: "add-line", alt: "One more" }), "Round"),
      ],
      { gap: 8 },
    ),
    `export default class CartLine extends Container {
  // Which item of Store.menu it shows.
  public index: number = 0;

  private showCount(): void {
    let item: Item = Store.menu[this.index];
    Count.text = String(item.count);
    LinePrice.text = "$" + String(item.price * item.count);
  }

  private start() {
    LinePicture.url = Store.menu[this.index].picture;
    LineName.text = Store.menu[this.index].name;
    this.showCount();
  }

  @on(LessButton.pressed)
  private onLess() {
    Store.menu[this.index].count = Store.menu[this.index].count - 1;
    this.showCount();
    if (Store.menu[this.index].count === 0) {
      this.remove();
    }
  }

  @on(MoreButton.pressed)
  private onMore() {
    Store.menu[this.index].count = Store.menu[this.index].count + 1;
    this.showCount();
  }
}`,
  );
  const cartLine: Scene = { ...scene("CartLine", lineRoot), folder: components.id };

  const nameField = withModifiers(
    node("Field", "NameField", { label: "Name" }, [
      node("TextInput", "NameInput", { placeholder: "", value: "", required: true }),
    ]),
    "Validator",
  );
  const order = scene(
    "Order",
    withCode(
      column(
        "Order",
        [
          title("OrderTitle", "Your Order", 36, { level: "1" }),
          withStyle(
            column(
              "Empty",
              [
                label("EmptyText", "Your cart is empty."),
                button("BrowseButton", "View Menu", { alignSelf: "center" }),
              ],
              { gap: 16, align: "center" },
            ),
            "Card",
          ),
          row(
            "Checkout",
            [
              withStyle(
                column(
                  "Cart",
                  [
                    column("Lines", [], { gap: 14 }),
                    node("Separator", "Divider"),
                    row("TotalRow", [
                      label("TotalLabel", "Total", { expand: true, fontWeight: "bold" }),
                      title("Total", "$0", 26, { level: "3" }),
                    ]),
                  ],
                  { gap: 12, width: "300", expand: true },
                ),
                "Card",
              ),
              withStyle(
                column(
                  "Pickup",
                  [
                    node("Form", "OrderForm", { gap: 18, clearOnSubmit: true }, [
                      {
                        ...nameField,
                        props: {
                          ...nameField.props,
                          "validator.maxLength": 30,
                          "validator.message": "Use 1 to 30 characters.",
                        },
                      },
                      node("Field", "TimeField", { label: "Pickup in" }, [
                        node("Dropdown", "TimeInput", {
                          options: ["15 minutes", "30 minutes", "1 hour", "2 hours"],
                          value: "15 minutes",
                          width: "100%",
                        }),
                      ]),
                      node("SubmitButton", "SendButton", { text: "Place Order", width: "100%" }),
                    ]),
                  ],
                  { width: "300", expand: true },
                ),
                "Card",
              ),
            ],
            { wrap: true, gap: 16, align: "start", visible: false },
          ),
          node("Dialog", "Thanks", { borderRadius: 16, paddingX: 28, paddingY: 28 }, [
            title("ThanksTitle", "Order Placed", 28),
            label("ThanksText", ""),
            button("CloseButton", "Done"),
          ]),
        ],
        { gap: 20 },
      ),
      `onStart(async () => {
  let index: number = 0;
  for (const item of Store.menu) {
    if (item.count > 0) {
      spawn(CartLine, Lines, { index: index });
    }
    index = index + 1;
  }
});

onFrame((delta: number) => {
  let total: number = 0;
  for (const item of Store.menu) {
    total = total + item.price * item.count;
  }
  Total.text = "$" + String(total);
  Checkout.visible = total > 0;
  Empty.visible = total === 0;
});

BrowseButton.pressed.listen(() => {
  subscenes.switchTo("Menu");
});

OrderForm.submitted.listen(() => {
  ThanksText.text = "Thanks, " + NameInput.value + ". Your order will be ready in " + TimeInput.value + ".";
  Thanks.visible = true;
  for (const item of Store.menu) {
    item.count = 0;
  }
  Lines.clear();
});

CloseButton.pressed.listen(() => {
  Thanks.visible = false;
  subscenes.switchTo("Home");
});`,
    ),
  );

  const tabRoot = withCode(
    withStyle(button("Tab", "Home"), "Tab"),
    `export default class Tab extends Button {
  public page: string = "Home";

  private mark(): void {
    this.background = subscenes.name === this.page ? "${TILE}" : "#ffffff";
    this.color = subscenes.name === this.page ? "${GREEN}" : "${INK}";
  }

  private start() {
    this.mark();
  }

  private update(delta: number) {
    this.mark();
  }

  @on(Tab.pressed)
  private onPressed() {
    subscenes.switchTo(this.page);
  }
}`,
  );
  const tab: Scene = { ...scene("Tab", tabRoot), folder: components.id };
  const tabs = ["Home", "Menu", "Order"].map((page) => ({
    ...place(tab, `${page}Tab`, { text: page }),
    fields: { [tabRoot.scripts![0]!]: { page } },
  }));

  const site = scene(
    "Site",
    column(
      "Site",
      [
        withCode(
          withStyle(
            column(
              "Header",
              [
                row(
                  "HeaderRow",
                  [
                    title("Name", "Corner Café", 20, { expand: true, wrap: false }),
                    row("Tabs", tabs, { gap: 0 }),
                  ],
                  { maxWidth: WIDTH, gap: 8 },
                ),
              ],
              { position: "sticky", top: "0", zIndex: 5 },
            ),
            "Bar",
          ),
          `onFrame((delta: number) => {
  let count: number = 0;
  for (const item of Store.menu) {
    count = count + item.count;
  }
  OrderTab.text = count > 0 ? "Order (" + String(count) + ")" : "Order";
});`,
        ),
        node("Subpages", "Pages", {
          expand: true,
          maxWidth: WIDTH + 40,
          paddingX: 20,
          paddingY: 32,
        }),
        withStyle(
          column("Footer", [
            row(
              "Contact",
              [
                title("FooterName", "Corner Café", 18, { expand: true, width: "240" }),
                muted("Address", "123 Main Street"),
                muted("Phone", "555-0100"),
                muted("Email", "hello@example.com"),
              ],
              { maxWidth: WIDTH, wrap: true, gap: 16 },
            ),
          ]),
          "Bar",
        ),
      ],
      { gap: 0 },
    ),
    { title: "Corner Café", background: PAGE },
  );

  const items = Object.entries(MENU).flatMap(([section, list]) =>
    list.map(
      ([name, about, price, picture, popular = false]) =>
        `  { name: "${name}", about: "${about}", section: "${section}", price: ${price}, picture: "${art.ref(picture)}", popular: ${popular}, count: 0 },`,
    ),
  );

  return organize(
    addStyles(
      projectOf(
        "app",
        { font: fonts.ref("nunito") },
        {
          main: site.id,
          scenes: [
            site,
            { ...home, parent: site.id },
            { ...menu, parent: site.id },
            { ...order, parent: site.id },
            product,
            shelf,
            cartLine,
            tab,
          ],
          folders: [components, pictureFolder, font],
          assets: [
            ...art.assets(pictureFolder.id),
            ...fonts.assets(font.id, ["bricolage", "nunito"]),
          ],
          files: [
            autoload(
              "Store",
              `type Item = {
  name: string;
  about: string;
  section: string;
  price: number;
  picture: ImageAsset;
  popular: boolean;
  count: number;
};

// \`count\` is how many are in the cart.
let menu: Item[] = [
${items.join("\n")}
];`,
            ),
          ],
        },
      ),
      [
        {
          name: "Buttons",
          types: ["Button", "SubmitButton"],
          props: {
            background: GREEN,
            color: "#ffffff",
            fontSize: 16,
            fontWeight: "bold",
            borderRadius: 10,
            paddingX: 20,
            paddingY: 12,
          },
        },
        {
          name: "Outline",
          props: {
            background: "#ffffff",
            color: GREEN,
            borderWidth: 1,
            borderColor: "#c4cfc6",
            paddingY: 11,
          },
        },
        {
          name: "Tab",
          props: { background: "#ffffff", color: INK, paddingX: 9, paddingY: 8 },
        },
        {
          name: "Small Button",
          props: { fontSize: 15, paddingX: 14, paddingY: 7, alignSelf: "center" },
        },
        {
          name: "Round",
          props: {
            background: TILE,
            color: GREEN,
            width: "36",
            alignSelf: "center",
            height: "36",
            borderRadius: 18,
            fontSize: 20,
            lineHeight: 1,
            paddingX: 0,
            paddingY: 0,
          },
        },
        {
          name: "Text",
          types: ["Label", "Paragraph", "Field"],
          props: { color: INK, fontSize: 16 },
        },
        { name: "Muted", props: { color: MUTED, fontSize: 15 } },
        {
          name: "Title",
          props: { color: INK, font: fonts.ref("bricolage"), fontWeight: "bold" },
        },
        {
          name: "Bar",
          props: { background: "#ffffff", borderRadius: 0, paddingX: 20, paddingY: 14 },
        },
        { name: "Tile", props: { background: TILE, borderRadius: 12 } },
        {
          name: "Card",
          props: {
            background: "#ffffff",
            borderWidth: 1,
            borderColor: LINE,
            borderRadius: 16,
            paddingX: 14,
            paddingY: 14,
          },
        },
      ],
    ),
  );
}
